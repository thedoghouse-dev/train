component {
    variables.input = new Input();
    variables.micro = new Micronutrients();

    // Called inside the same repeatable-read snapshot as the rest of the account.
    function snapshot(required numeric userId, required array library) {
        var result = {"items":library,"entries":[],"drafts":[]};
        var byId = {};
        for (var item in library) byId[item.id]=item;
        for (var row in queryExecute("SELECT item_id,photos,ingredient_text,label_calories,servings_per_package
            FROM nutrition_packages WHERE user_id=?",[userId])) {
            byId[row.item_id]["package"]={"photos":deserializeJSON(row.photos),"ingredientText":row.ingredient_text,
                "calories":row.label_calories ?: "","servingsPerPackage":row.servings_per_package};
        }
        for (var row in queryExecute("SELECT id,DATE_FORMAT(logged_on,'%Y-%m-%d') day_key,TIME_FORMAT(eaten_at,'%H:%i') meal_time,
            item_id,name,servings,eaten_grams,serving_grams,protein,carbs,fat,micronutrients,menu_lookup
            FROM nutrition_entries WHERE user_id=? ORDER BY id",[userId])) {
            var entry={"id":val(row.id),"loggedOn":row.day_key,"eatenAt":row.meal_time ?: "","itemId":val(row.item_id ?: 0),
                "name":row.name,"servings":val(row.servings),"grams":val(row.eaten_grams ?: 0),"servingGrams":val(row.serving_grams ?: 0),
                "protein":val(row.protein),"carbs":val(row.carbs),"fat":val(row.fat),"micronutrients":variables.micro.stored(row)};
            if (len(row.menu_lookup ?: "")) entry["menuLookup"]=deserializeJSON(row.menu_lookup);
            arrayAppend(result.entries,entry);
        }
        for (var row in queryExecute("SELECT id,DATE_FORMAT(logged_on,'%Y-%m-%d') day_key,TIME_FORMAT(eaten_at,'%H:%i') meal_time,
            image,details,revision FROM nutrition_meal_drafts WHERE user_id=? ORDER BY created_at,id",[userId])) {
            var draft={"id":row.id,"loggedOn":row.day_key,"eatenAt":row.meal_time ?: "",
                "revision":val(row.revision),"details":deserializeJSON(row.details)};
            if (structKeyExists(draft.details,"transcript")) draft["photos"]=len(row.image) ? deserializeJSON(row.image) : [];
            else draft["image"]=row.image;
            arrayAppend(result.drafts,draft);
        }
        return result;
    }

    // Ignore JSON key order. A queue per distinct record preserves identical meals and foods.
    private function canonical(required any value) {
        var parts=[];
        if (isArray(value)) {
            for (var v in value) arrayAppend(parts,canonical(v));
            return "[" & arrayToList(parts) & "]";
        }
        if (isStruct(value)) {
            var keys=structKeyArray(value);
            arraySort(keys,"textnocase");
            for (var k in keys) arrayAppend(parts,serializeJSON(lcase(k)) & ":" & canonical(value[k]));
            return "{" & arrayToList(parts) & "}";
        }
        return serializeJSON(toString(value));
    }

    private function signature(required struct row) {
        var fields=structCopy(row);
        structDelete(fields,"id");
        return hash(canonical(fields),"SHA-256");
    }

    private function indexRows(required array rows) {
        var matches={};
        for (var row in rows) {
            var key=signature(row);
            if (!structKeyExists(matches,key)) matches[key]=[];
            arrayAppend(matches[key],row.id);
        }
        return matches;
    }

    private function takeMatch(required struct matches,required struct row) {
        var key=signature(row);
        if (!structKeyExists(matches,key) || !arrayLen(matches[key])) return 0;
        var id=matches[key][1];
        arrayDeleteAt(matches[key],1);
        return id;
    }

    private function mapped(required struct ids,required struct data) {
        var id=variables.input.number(data,"itemId",1,9007199254740991);
        if (!structKeyExists(ids,id)) variables.input.fail("Unknown food or recipe in backup.");
        return ids[id];
    }

    function restore(required numeric userId, required struct data, required struct counts) {
        var input=variables.input;
        for (var key in ["items","entries","drafts"]) {
            if (!structKeyExists(data,key)) input.fail("Incomplete nutrition backup.");
            for (var row in input.items(data,key,100000)) input.object(row);
        }
        var nutrition=new Nutrition();
        var current=nutrition.forAccount(userId,true);
        var items=indexRows(current.items);
        var entries=indexRows(current.entries);
        var ids={};
        counts["nutritionItems"]=0;
        counts["nutritionEntries"]=0;
        counts["mealDrafts"]=0;
        for (var kind in ["food","recipe"]) {
            for (var item in data.items) {
                if (input.choice(item,"kind","food,recipe")!=kind) continue;
                var old=input.number(item,"id",1,9007199254740991);
                if (structKeyExists(ids,old)) input.fail("Duplicate nutrition item.");
                for (var ingredient in input.items(item,"ingredients",100)) {
                    if (kind!="recipe") input.fail("Unexpected food ingredients.");
                    ingredient.itemId=mapped(ids,input.object(ingredient));
                }
                var id=takeMatch(items,item);
                if (!id) {
                    if (!input.number(item,"servingGrams",0,100000,0,2)) structDelete(item,"servingGrams");
                    if (input.flag(item,"packaged")) {
                        if (kind!="food" || !structKeyExists(item,"package")) input.fail("Missing package label.");
                        var label=input.object(item.package);
                        for (var k in ["photos","ingredientText","calories","servingsPerPackage"])
                            item[k]=input.field(label,k);
                        item["requestId"]=createObject("java","java.util.UUID").randomUUID().toString();
                        id=new PackagedFoods().save(userId,item,signature(item)).id;
                    } else id=nutrition.saveItem(userId,item).id;
                    counts.nutritionItems++;
                }
                ids[old]=id;
            }
        }
        var captures={};
        for (var draft in data.drafts) {
            if (restoreDraft(userId,draft,ids,captures)) counts.mealDrafts++;
        }
        for (var entry in data.entries) {
            if (input.number(entry,"itemId",0,9007199254740991)) entry.itemId=mapped(ids,entry);
            if (takeMatch(entries,entry)) continue;
            restoreEntry(userId,entry,captures);
            counts.nutritionEntries++;
        }
    }

    private function validateSource(required struct item) {
        var input=variables.input;
        input.number(item,"calories",0,999999999999,-1,2);
        input.requiredText(item,"serving",160);
        if (!structKeyExists(item,"labelBasis")) {
            if (!reFindNoCase("^https://[a-z0-9.-]+(/|$)",input.requiredText(item,"source",1200)))
                input.fail("Invalid meal source.");
        } else {
            var basis=input.object(item.labelBasis);
            input.number(basis,"photoNumber",1,6);
            input.requiredText(basis,"printedServing",160);
            input.requiredText(basis,"unit",40);
            for (var key in ["labelQuantity","eatenQuantity"]) input.number(basis,key,0.000001,100000,-1,6);
            for (var key in ["calories","protein","carbs","fat"]) input.number(basis,key,0,10000,-1,2);
            variables.micro.readValues(basis);
            item["source"]="";
        }
    }

    private function restoreDraft(required numeric userId,required struct draft,required struct ids,required struct captures) {
        var input=variables.input;
        var id=input.uuid(draft,"id");
        var details=input.object(draft.details ?: {});
        var image="";
        var logged=structKeyExists(details,"logged");
        if (structKeyExists(details,"transcript")) {
            input.requiredText(details,"transcript",2000);
            input.text(details,"question",1000);
            var photos=[];
            for (var p in input.items(draft,"photos",6)) {
                input.object(p);
                arrayAppend(photos,{"label":input.requiredText(p,"label",60),"image":new MealPhoto().jpeg(p)});
            }
            image=serializeJSON(photos);
            for (var item in input.items(details,"matches",20)) {
                validateSource(input.object(item));
                input.requiredText(item,"name",120);
                for (var key in ["protein","carbs","fat"]) input.number(item,key,0,999999999999,-1,2);
                variables.micro.readValues(item,true);
            }
            if (logged) captures[id]=true;
        } else {
            if (logged) input.fail("Invalid meal note.");
            image=new MealPhoto().jpeg(draft);
            details=new MealDrafts().cleanDetails(details);
            for (var row in details.rows) {
                if (len(row.match) && !reFind("^fdc-[0-9]+$",row.match))
                    row.match=toString(mapped(ids,{"itemId":row.match}));
            }
        }
        var existing=queryExecute("SELECT JSON_VALUE(details,'$.logged') logged FROM nutrition_meal_drafts WHERE user_id=? AND id=?",[userId,id]);
        if (existing.recordCount) {
            if (logged && !len(existing.logged[1] ?: "")) input.fail("A saved draft conflicts with a logged meal.");
            return false;
        }
        if (!logged && queryExecute("SELECT request_id FROM nutrition_meal_receipts WHERE user_id=? AND request_id=?",[userId,id]).recordCount)
            return false;
        queryExecute("INSERT INTO nutrition_meal_drafts (user_id,id,logged_on,eaten_at,image,revision,details)
            VALUES (?,?,?,NULLIF(?,''),?,?,?)",[userId,id,input.calendarDay(draft,"loggedOn"),input.mealTime(draft),
            image,input.number(draft,"revision",1,2147483646),serializeJSON(details)]);
        return true;
    }

    // Preserve recorded portions and nutrient snapshots, including historical manual entries.
    private function restoreEntry(required numeric userId,required struct entry,required struct captures) {
        var input=variables.input;
        var menu="";
        if (structKeyExists(entry,"menuLookup")) {
            var source=input.object(entry.menuLookup);
            validateSource(source);
            if (!structKeyExists(captures,input.uuid(source,"captureId"))) input.fail("Missing meal note.");
            menu=serializeJSON(source);
        }
        var values=[userId,input.calendarDay(entry,"loggedOn"),input.mealTime(entry),input.number(entry,"itemId",0,9007199254740991),
            input.requiredText(entry,"name",120),input.number(entry,"servings",0.00000001,10000000,0,8),
            input.number(entry,"grams",0,100000,0,2),input.number(entry,"servingGrams",0,100000,0,2)];
        for (var key in ["protein","carbs","fat"]) arrayAppend(values,input.number(entry,key,0,999999999999999,-1,2));
        arrayAppend(values,serializeJSON(variables.micro.readValues(entry,true)));
        arrayAppend(values,menu);
        queryExecute("INSERT INTO nutrition_entries (user_id,logged_on,eaten_at,item_id,name,servings,eaten_grams,serving_grams,
            protein,carbs,fat,micronutrients,menu_lookup) VALUES (?,?,NULLIF(?,''),NULLIF(?,0),?,?,NULLIF(?,0),NULLIF(?,0),?,?,?,?,NULLIF(?,''))",values);
    }
}
