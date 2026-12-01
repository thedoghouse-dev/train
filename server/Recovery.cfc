component {
    variables.input = new Input();

    function listEntries(required numeric userId) {
        var rows = queryExecute("SELECT DATE_FORMAT(logged_on,'%Y-%m-%d') AS day_key,
            IFNULL(sleep_minutes,-1) AS sleep,IFNULL(energy,-1) AS energy,IFNULL(soreness,-1) AS soreness,notes
            FROM recovery_logs WHERE user_id=? ORDER BY logged_on DESC",[userId]);
        var entries = [];
        for (var row in rows) {
            var entry = {"loggedOn":row.day_key,"notes":row.notes ?: ""};
            if (row.sleep>=0) entry["sleepMinutes"]=val(row.sleep);
            if (row.energy>=0) entry["energy"]=val(row.energy);
            if (row.soreness>=0) entry["soreness"]=val(row.soreness);
            arrayAppend(entries,entry);
        }
        return entries;
    }

    function save(required numeric userId, required struct data, string mode="create") {
        var input = variables.input;
        var day = input.calendarDay(data,"loggedOn");
        var entry = {"loggedOn":day,"notes":input.text(data,"notes",4000)};
        var params = [];
        for (var key in ["sleepMinutes","energy","soreness"]) {
            var value = -1;
            if (len(input.text(data,key,12))) {
                value = input.number(data,key,key=="energy" ? 1 : 0,key=="sleepMinutes" ? 1440 : 5);
                entry[key]=value;
            }
            arrayAppend(params,value);
        }
        if (structCount(entry)==2 && !len(entry.notes)) input.fail("Enter sleep, energy, soreness or a note.");
        arrayAppend(params,entry.notes);
        arrayAppend(params,userId);
        arrayAppend(params,day);
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var exists = queryExecute("SELECT user_id FROM recovery_logs WHERE user_id=? AND logged_on=?",[userId,day]).recordCount;
            if (exists && mode=="restore") return false;
            if (exists && mode=="create") input.fail("An entry already exists for this date. Edit it in recovery history.",409);
            if (!exists && mode=="edit") input.fail("Recovery entry not found.",404);
            if (exists) {
                queryExecute("UPDATE recovery_logs SET sleep_minutes=NULLIF(?,-1),energy=NULLIF(?,-1),soreness=NULLIF(?,-1),
                    notes=? WHERE user_id=? AND logged_on=?",params);
            } else {
                queryExecute("INSERT INTO recovery_logs (sleep_minutes,energy,soreness,notes,user_id,logged_on)
                    VALUES (NULLIF(?,-1),NULLIF(?,-1),NULLIF(?,-1),?,?,?)",params);
            }
        }
        return mode=="restore" ? true : entry;
    }

    function remove(required numeric userId, required struct data) {
        queryExecute("DELETE FROM recovery_logs WHERE user_id=? AND logged_on=?",
            [userId,variables.input.calendarDay(data,"loggedOn")],{result:"local.removed"});
        if (!removed.recordCount) variables.input.fail("Recovery entry not found.",404);
        return {"ok":true};
    }
}
