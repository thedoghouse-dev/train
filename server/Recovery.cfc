component {
    variables.input = new Input();

    function rotation(required struct latest, required struct preferences) {
        var hours = val(preferences.age ?: 0) >= 65 ? 72 : 48;
        var after = {};
        for (var muscle in latest) after[muscle] = latest[muscle].at + hours * 3600000;
        return {"hours":hours,"preferOtherUntil":after};
    }

    function flags(required numeric userId) {
        return queryExecute("SELECT muscle_id AS muscle,DATE_FORMAT(logged_on,'%Y-%m-%d') AS loggedOn
            FROM muscle_soreness_flags WHERE user_id=? ORDER BY logged_on DESC,muscle_id",[userId],{returnType:"array"});
    }

    function flagMuscle(required numeric userId, required struct data, boolean clear=false) {
        var day = variables.input.calendarDay(data,"loggedOn");
        var muscle = variables.input.requiredText(data,"muscle",24);
        if (!queryExecute("SELECT id FROM muscle_groups WHERE id=?",[muscle]).recordCount)
            variables.input.fail("Unknown muscle group.");
        if (clear) queryExecute("DELETE FROM muscle_soreness_flags WHERE user_id=? AND logged_on=? AND muscle_id=?",[userId,day,muscle]);
        else queryExecute("INSERT INTO muscle_soreness_flags (user_id,logged_on,muscle_id) VALUES (?,?,?)
            ON DUPLICATE KEY UPDATE muscle_id=VALUES(muscle_id)",[userId,day,muscle]);
        return {"ok":true};
    }

    private function profileToday() {
        var offset = getHttpRequestData(false).headers["X-Training-UTC-Offset"] ?: "0";
        if (!reFind("^-?[0-9]{1,3}$",offset) || abs(val(offset)) > 840) offset = 0;
        var zone = createObject("java","java.time.ZoneOffset").ofTotalSeconds(javaCast("int",val(offset)*60));
        return createObject("java","java.time.LocalDate").now(zone);
    }

    function ageFromBirthday(required string birthday) {
        var birth = createObject("java","java.time.LocalDate").parse(birthday);
        var today = profileToday();
        return createObject("java","java.time.Period").between(birth,today).getYears();
    }

    function saveProfileBirthday(required numeric userId, required struct data) {
        if (structKeyExists(data,"birthday")) {
            var birthday = variables.input.text(data,"birthday",10);
            if (len(birthday)) {
                birthday = variables.input.calendarDay(data,"birthday");
                if (compare(birthday,profileToday().toString())>0) variables.input.fail("Birthday cannot be in the future.");
                if (ageFromBirthday(birthday)>125) variables.input.fail("Check the year of your birthday.");
                queryExecute("UPDATE user_settings SET birth_date=?,profile_age=NULL WHERE user_id=?",[birthday,userId]);
            } else {
                queryExecute("UPDATE user_settings SET birth_date=NULL WHERE user_id=?",[userId]);
            }
            return;
        }
        if (!structKeyExists(data,"age")) return;
        var age = len(variables.input.text(data,"age",3)) ? variables.input.number(data,"age",1,125) : 0;
        queryExecute("UPDATE user_settings SET profile_age=NULLIF(?,0) WHERE user_id=? AND birth_date IS NULL",[age,userId]);
    }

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
