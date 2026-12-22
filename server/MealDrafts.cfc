component {
    variables.input = new Input();

    function listDrafts(required numeric userId) {
        var drafts = [];
        var rows = queryExecute("SELECT id, DATE_FORMAT(logged_on,'%Y-%m-%d') day_key,TIME_FORMAT(eaten_at,'%H:%i') meal_time, details FROM nutrition_meal_drafts WHERE user_id=? AND JSON_VALUE(details,'$.logged') IS NULL ORDER BY created_at DESC,id",[userId]);
        for (var row in rows) {
            var details = deserializeJSON(row.details);
            arrayAppend(drafts,{"id":row.id,"loggedOn":row.day_key,"eatenAt":row.meal_time ?: "","title":details.transcript ?: arrayToList(details.labels,", "),"estimate":details.estimate});
        }
        return drafts;
    }

    function getDraft(required numeric userId, required struct data) {
        var id = variables.input.uuid(data,"id");
        var rows = queryExecute("SELECT image,revision,DATE_FORMAT(logged_on,'%Y-%m-%d') day_key,TIME_FORMAT(eaten_at,'%H:%i') meal_time,details FROM nutrition_meal_drafts WHERE user_id=? AND id=? AND JSON_VALUE(details,'$.logged') IS NULL",[userId,id]);
        if (!rows.recordCount) variables.input.fail("Meal draft not found.",404);
        var draft = {"id":id,"loggedOn":rows.day_key[1],"eatenAt":rows.meal_time[1] ?: "","image":rows.image[1],"revision":val(rows.revision[1]),"details":deserializeJSON(rows.details[1])};
        if (structKeyExists(draft.details,"transcript")) {
            draft["photos"] = len(draft.image) ? deserializeJSON(draft.image) : [];
            draft.image="";
        }
        return draft;
    }

    function createDraft(required numeric userId, required struct data) {
        var day = variables.input.calendarDay(data,"loggedOn");
        var id = variables.input.uuid(data,"id");
        var spoken = structKeyExists(data,"transcript");
        var photo = spoken ? "" : new MealPhoto().jpeg(data);
        var details = {"labels":[],"estimate":{},"rows":[]};
        if (spoken) {
            details["transcript"] = variables.input.requiredText(data,"transcript",2000);
            details["matches"] = [];
            details["question"] = "";
        }
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            if (queryExecute("SELECT request_id FROM nutrition_meal_receipts WHERE user_id=? AND request_id=?",[userId,id]).recordCount) variables.input.fail("Meal already logged.",409);
            queryExecute("INSERT INTO nutrition_meal_drafts (user_id,id,logged_on,eaten_at,image,details) VALUES (?,?,?,NULLIF(?,''),?,?) ON DUPLICATE KEY UPDATE id=VALUES(id)",
                [userId,id,day,variables.input.mealTime(data),photo,serializeJSON(details)]);
        }
        return getDraft(userId,data);
    }

    function updateDraft(required numeric userId, required struct data) {
        var id = variables.input.uuid(data,"id");
        var revision = variables.input.number(data,"revision",1,2147483646);
        var day = variables.input.calendarDay(data,"loggedOn");
        var details = variables.input.object(data.details ?: {});
        var cleaned = cleanDetails(details);
        queryExecute("UPDATE nutrition_meal_drafts SET revision=revision+1,logged_on=?,eaten_at=COALESCE(NULLIF(?,''),eaten_at),details=? WHERE user_id=? AND id=? AND revision=? AND JSON_VALUE(details,'$.transcript') IS NULL",
            [day,variables.input.mealTime(data),serializeJSON(cleaned),userId,id,revision],{result:"local.updated"});
        if (!updated.recordCount) variables.input.fail("Draft changed or was removed. Reopen it to continue.",409);
        return {"revision":revision+1};
    }

    function cleanDetails(required struct details) {
        var labels = variables.input.items(details,"labels",40);
        var rows = variables.input.items(details,"rows",40);
        var cleaned = {"labels":[],"estimate":{},"rows":[]};
        for (var label in labels) arrayAppend(cleaned.labels,variables.input.requiredText({"label":label},"label",120));
        var estimate = variables.input.object(details.estimate ?: {});
        if (structCount(estimate)) {
            for (var k in ["protein","carbs","fat"]) cleaned.estimate[k] = variables.input.number(estimate,k,0,10000,-1,2);
        }
        for (var row in rows) {
            variables.input.object(row);
            arrayAppend(cleaned.rows,{"label":variables.input.text(row,"label",120),"query":variables.input.text(row,"query",120),
                "match":variables.input.text(row,"match",24),"unit":variables.input.choice(row,"unit","grams,servings"),
                "amount":variables.input.text(row,"amount",20)});
        }
        return cleaned;
    }

    function discard(required numeric userId,required struct data) {
        var id = variables.input.uuid(data,"id");
        var revision = variables.input.number(data,"revision",1,2147483647);
        queryExecute("DELETE FROM nutrition_meal_drafts WHERE user_id=? AND id=? AND revision=? AND JSON_VALUE(details,'$.logged') IS NULL",[userId,id,revision],{result:"local.removed"});
        if (!removed.recordCount) variables.input.fail("Draft changed or was removed. Reopen it to continue.",409);
        return {"ok":true};
    }
}
