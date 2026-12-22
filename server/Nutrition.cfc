component {
    variables.input = new Input();
    variables.micro = new Micronutrients();
    variables.keys = ["protein","carbs","fat"];

    private function gramBasis(required struct row) {
        if (val(row.serving_grams ?: 0)>0) return val(row.serving_grams);
        if (reFindNoCase("^[0-9]{1,5}([.][0-9]{1,2})? *g$",trim(row.serving))) return val(trim(row.serving));
        return 0;
    }

    private function macros(required struct data) {
        var values = {};
        for (var key in variables.keys) values[key] = variables.input.number(data,key,0,10000,-1,2);
        return values;
    }

    private function servings(required struct data, string key="servings") {
        return variables.input.number(data,key,0.01,1000,0,2);
    }

    private function item(required numeric userId, required struct data) {
        var id = variables.input.number(data,"itemId",1,9007199254740991);
        var rows = queryExecute("SELECT name,kind,serving,serving_grams,protein,carbs,fat,micronutrients FROM nutrition_items WHERE user_id=? AND id=?",[userId,id]);
        for (var row in rows) return row;
        variables.input.fail("Food or recipe not found.",404);
    }

    function saveItem(required numeric userId, required struct data) {
        var kind = variables.input.choice(data,"kind","food,recipe");
        var name = variables.input.requiredText(data,"name",120);
        var portion = "portion";
        var portions = 1;
        var ingredients = [];
        var nutrients = {};
        var micros = [];
        transaction {
            if (kind=="food") {
                portion = variables.input.requiredText(data,"serving",100);
                nutrients = macros(data);
                micros = variables.micro.readValues(data);
            } else {
                portions = servings(data,"yieldServings");
                ingredients = variables.input.items(data,"ingredients",100);
                if (!arrayLen(ingredients)) variables.input.fail("Add at least one ingredient.");
                nutrients = {"protein":0,"carbs":0,"fat":0};
                for (var ingredient in ingredients) {
                    var food = item(userId,variables.input.object(ingredient));
                    if (food.kind!="food") variables.input.fail("Choose a food for each ingredient.");
                    var quantity = servings(ingredient);
                    variables.micro.add(micros,variables.micro.stored(food),quantity);
                    for (var key in variables.keys) nutrients[key] += food[key] * quantity;
                }
                for (var micronutrient in micros) micronutrient.amount /= portions;
                for (var key in variables.keys) nutrients[key] /= portions;
            }
            var servingGrams = 0;
            if (len(variables.input.field(data,"servingGrams"))) {
                servingGrams = variables.input.number(data,"servingGrams",0.01,100000,0,2);
            }
            queryExecute("INSERT INTO nutrition_items (user_id,kind,name,serving,yield_servings,serving_grams,protein,carbs,fat,micronutrients)
                VALUES (?,?,?,?,?,NULLIF(?,0),?,?,?,?)",[userId,kind,name,portion,portions,servingGrams,nutrients.protein,nutrients.carbs,nutrients.fat,serializeJSON(micros)],{result:"local.created"});
            var id = val(created.generatedKey);
            for (var i=1; i<=arrayLen(ingredients); i++) {
                queryExecute("INSERT INTO nutrition_ingredients (recipe_id,position,food_id,servings) VALUES (?,?,?,?)",
                    [id,i,ingredients[i].itemId,ingredients[i].servings]);
            }
        }
        return {"id":id};
    }

    function logEntry(required numeric userId, required struct data) {
        var day = variables.input.calendarDay(data,"loggedOn");
        var id = variables.input.number(data,"itemId",0,9007199254740991);
        var quantity = 1;
        var name = "";
        var nutrients = {};
        var grams = 0;
        var basis = 0;
        if (id) {
            nutrients = item(userId,data);
            if (structKeyExists(data,"grams")) {
                if (structKeyExists(data,"servings")) variables.input.fail("Choose grams or servings.");
                grams = variables.input.number(data,"grams",0.01,100000,0,2);
                basis = gramBasis(nutrients);
                if (!basis) variables.input.fail("This item needs a known serving weight to log grams.");
                quantity = grams / basis;
            } else {
                quantity = servings(data);
            }
            name = nutrients.name;
        } else {
            nutrients = macros(data);
            name = variables.input.requiredText(data,"name",120);
        }
        var micros = variables.micro.add([],id ? variables.micro.stored(nutrients) : variables.micro.readValues(data),quantity);
        queryExecute("INSERT INTO nutrition_entries (user_id,logged_on,eaten_at,item_id,name,servings,eaten_grams,serving_grams,protein,carbs,fat,micronutrients)
            VALUES (?,?,NULLIF(?,''),NULLIF(?,0),?,?,NULLIF(?,0),NULLIF(?,0),?,?,?,?)",[userId,day,variables.input.mealTime(data),id,name,quantity,grams,basis,nutrients.protein*quantity,
            nutrients.carbs*quantity,nutrients.fat*quantity,serializeJSON(micros)],{result:"local.created"});
        return {"id":val(created.generatedKey)};
    }

    function logMeal(required numeric userId, required struct data, required string requestHash) {
        var day = variables.input.calendarDay(data,"loggedOn");
        var foods = variables.input.items(data,"foods",40);
        var requestId = variables.input.uuid(data,"requestId");
        if (!arrayLen(foods)) variables.input.fail("Confirm at least one food.");
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var prior = queryExecute("SELECT request_hash FROM nutrition_meal_receipts WHERE user_id=? AND request_id=?",[userId,requestId]);
            if (prior.recordCount) {
                if (prior.request_hash[1]!=requestHash) variables.input.fail("This meal was already logged. Reopen the diary to review it.",409);
                return {"ok":true};
            }
            var eatenAt = variables.input.mealTime(data);
            if (structKeyExists(data,"draftRevision")) {
                if (!len(eatenAt)) {
                    var draftTime = queryExecute("SELECT TIME_FORMAT(eaten_at,'%H:%i') meal_time FROM nutrition_meal_drafts WHERE user_id=? AND id=?",[userId,requestId]);
                    if (draftTime.recordCount) eatenAt = draftTime.meal_time[1] ?: "";
                }
                new MealDrafts().discard(userId,{"id":requestId,"revision":data.draftRevision});
            }
            queryExecute("INSERT INTO nutrition_meal_receipts (user_id,request_id,request_hash) VALUES (?,?,?)",[userId,requestId,requestHash]);
            for (var food in foods) {
                variables.input.object(food);
                if (structKeyExists(food,"fdcId")) {
                    var refId = variables.input.number(food,"fdcId",1,99999999);
                    var catalog = new FoodReference().catalog();
                    if (!structKeyExists(catalog,refId)) variables.input.fail("Unknown USDA food.");
                    var ref = catalog[refId];
                    var serving = "USDA FDC " & refId & " (100 g)";
                    var foodName = left(ref[1],120);
                    if (structKeyExists(food,"beverageName")) {
                        if (!structKeyExists(new FoodReference().beverages(),refId)) variables.input.fail("Choose a beverage reference.");
                        foodName = variables.input.requiredText(food,"beverageName",120);
                        serving = "Drink FDC " & refId & " (100 g)";
                    }
                    var existing = queryExecute("SELECT id FROM nutrition_items WHERE user_id=? AND serving=? AND name=? AND serving_grams=100 AND protein=? AND carbs=? AND fat=? LIMIT 1",
                        [userId,serving,foodName,ref[2],ref[3],ref[4]]);
                    if (existing.recordCount) food.itemId = existing.id[1];
                    else {
                        queryExecute("INSERT INTO nutrition_items (user_id,kind,name,serving,yield_servings,serving_grams,protein,carbs,fat) VALUES (?,'food',?,?,1,100,?,?,?)",
                            [userId,foodName,serving,ref[2],ref[3],ref[4]],{result:"local.created"});
                        food.itemId = created.generatedKey;
                    }
                }
                variables.input.number(food,"itemId",1,9007199254740991);
                food.loggedOn = day;
                food.eatenAt = eatenAt;
                logEntry(userId,food);
            }
        }
        return {"ok":true};
    }

    function remove(required numeric userId, required struct data) {
        var id = variables.input.number(data,"id",1,9007199254740991);
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var row=queryExecute("SELECT JSON_VALUE(menu_lookup,'$.captureId') AS capture_id FROM nutrition_entries WHERE user_id=? AND id=?",[userId,id]);
            if (!row.recordCount) variables.input.fail("Nutrition entry not found.",404);
            queryExecute("DELETE FROM nutrition_entries WHERE user_id=? AND id=?",[userId,id]);
            var capture=row.capture_id[1] ?: "";
            if (len(capture)) {
                queryExecute("DELETE FROM nutrition_meal_drafts WHERE user_id=? AND id=? AND JSON_VALUE(details,'$.logged') IS NOT NULL
                    AND NOT EXISTS (SELECT 1 FROM nutrition_entries WHERE user_id=? AND JSON_VALUE(menu_lookup,'$.captureId')=?)",
                    [userId,capture,userId,capture]);
            }
        }
        return {"ok":true};
    }

    private function macroEnergy(required struct values) {
        return values.protein * 4 + values.carbs * 4 + values.fat * 9;
    }

    // USDA SR Legacy is a fixed release. Saved USDA items retain the FDC ID and 100 g basis.
    private function applyBeverageEnergy(required array library) {
        var reference = new FoodReference().beverages();
        var byId = {};
        for (var food in library) {
            byId[food.id] = food;
            if (!reFind("^(USDA|Drink) FDC [0-9]+ [(]100 g[)]$",food.serving) || food.servingGrams!=100) continue;
            var fdc = listGetAt(food.serving,3," ");
            if (!structKeyExists(reference,fdc)) continue;
            var ref = reference[fdc];
            if ((left(food.serving,4)=="USDA" && food.name!=left(ref.name,120)) || food.protein!=ref.protein || food.carbs!=ref.carbs || food.fat!=ref.fat) continue;
            food["beverageId"] = fdc;
            food["referenceName"] = ref.name;
            food["calories"] = ref.calories;
            food["alcoholGrams"] = ref.alcoholGrams ?: 0;
        }
        for (var recipe in library) {
            if (recipe.kind!="recipe") continue;
            var energy = 0;
            var alcohol = 0;
            var hasBeverage = false;
            for (var ingredient in recipe.ingredients) {
                var part = byId[ingredient.itemId];
                hasBeverage = hasBeverage || structKeyExists(part,"beverageId");
                energy += (structKeyExists(part,"calories") ? part.calories : macroEnergy(part)) * ingredient.servings;
                alcohol += (part.alcoholGrams ?: 0) * ingredient.servings;
            }
            if (hasBeverage) {
                recipe["calories"] = energy / recipe.yieldServings;
                recipe["alcoholGrams"] = alcohol / recipe.yieldServings;
            }
        }
        return byId;
    }

    function forAccount(required numeric userId, boolean exporting=false) {
        var library = [];
        var entries = [];
        var days = {};
        var ingredients = {};
        var rows = queryExecute("SELECT g.recipe_id,g.food_id,g.servings FROM nutrition_ingredients g
            JOIN nutrition_items i ON i.id=g.recipe_id WHERE i.user_id=? ORDER BY g.recipe_id,g.position",[userId]);
        for (var row in rows) {
            if (!structKeyExists(ingredients,row.recipe_id)) ingredients[row.recipe_id] = [];
            arrayAppend(ingredients[row.recipe_id],{"itemId":val(row.food_id),"servings":val(row.servings)});
        }
        rows = queryExecute("SELECT i.*,p.item_id AS package_id FROM nutrition_items i LEFT JOIN nutrition_packages p ON p.item_id=i.id WHERE i.user_id=? ORDER BY i.name,i.id",[userId]);
        for (var row in rows) arrayAppend(library,{"id":val(row.id),"kind":row.kind,"micronutrients":variables.micro.stored(row),"packaged":val(row.package_id ?: 0)>0,"name":row.name,
            "serving":row.serving,"servingGrams":gramBasis(row),"yieldServings":val(row.yield_servings),"ingredients":ingredients[row.id] ?: [],
            "protein":val(row.protein),"carbs":val(row.carbs),"fat":val(row.fat)});
        if (exporting) return new NutritionBackup().snapshot(userId,library);
        var itemById = applyBeverageEnergy(library);
        rows = queryExecute("SELECT *,DATE_FORMAT(logged_on,'%Y-%m-%d') AS day_key,TIME_FORMAT(eaten_at,'%H:%i') meal_time FROM nutrition_entries
            WHERE user_id=? ORDER BY logged_on DESC,eaten_at DESC,id DESC",[userId]);
        for (var row in rows) {
            var day = row.day_key;
            var entry = {"id":val(row.id),"loggedOn":day,"eatenAt":row.meal_time ?: "","itemId":val(row.item_id ?: 0),"name":row.name,"servings":val(row.servings)};
            if (val(row.eaten_grams ?: 0)) entry["grams"] = val(row.eaten_grams);
            if (!structKeyExists(days,day)) days[day] = {"protein":0,"carbs":0,"fat":0};
            for (var key in variables.keys) {
                entry[key] = val(row[key]);
                days[day][key] += entry[key];
            }
            if (entry.itemId && structKeyExists(itemById[entry.itemId],"calories")) {
                var source = itemById[entry.itemId];
                entry["calories"] = source.calories * entry.servings;
                entry["alcoholGrams"] = source.alcoholGrams * entry.servings;
                days[day]["calorieAdjustment"] = (days[day].calorieAdjustment ?: 0) + entry.calories - macroEnergy(entry);
                days[day]["alcoholGrams"] = (days[day].alcoholGrams ?: 0) + entry.alcoholGrams;
            }
            if (len(row.menu_lookup ?: "")) {
                var menu = deserializeJSON(row.menu_lookup);
                entry["menuLookup"] = menu;
                entry["calories"] = menu.calories;
                days[day]["calorieAdjustment"] = (days[day].calorieAdjustment ?: 0) + menu.calories - macroEnergy(entry);
            }
            entry["micronutrients"] = variables.micro.stored(row);
            if (arrayLen(entry.micronutrients)) {
                if (!structKeyExists(days[day],"micronutrients")) days[day]["micronutrients"] = [];
                variables.micro.add(days[day].micronutrients,entry.micronutrients);
            }
            arrayAppend(entries,entry);
        }
        for (var dayKey in days) {
            var total = days[dayKey];
            if (structKeyExists(total,"calorieAdjustment")) {
                total["calories"] = macroEnergy(total) + total.calorieAdjustment;
                structDelete(total,"calorieAdjustment");
            }
        }
        var access = new OpenRouterKeys().status(userId);
        return {"micronutrientCatalog":variables.micro.catalog(),"drafts":new MealDrafts().listDrafts(userId),"personalKeySaved":access.personal,"photoEnabled":access.available,"items":library,"entries":entries,"days":days};
    }
}
