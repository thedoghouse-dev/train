component {
    variables.input = new Input();

    function listEntries(required numeric userId) {
        var entries = [];
        var rows = queryExecute("SELECT id,device,DATE_FORMAT(measured_on,'%Y-%m-%d') day_key,TIME_FORMAT(measured_at,'%H:%i') clock_time,
            systolic,diastolic,spo2,pulse FROM health_readings WHERE user_id=? ORDER BY measured_on DESC,measured_at DESC,id",[userId]);
        for (var row in rows) {
            var entry={"id":row.id,"device":row.device,"measuredOn":row.day_key,"measuredAt":row.clock_time};
            for (var key in ["systolic","diastolic","spo2","pulse"]) if (isNumeric(row[key])) entry[key]=val(row[key]);
            arrayAppend(entries,entry);
        }
        return entries;
    }

    function save(required numeric userId,required struct data,string mode="create") {
        var id=variables.input.uuid(data,"id");
        var day=variables.input.calendarDay(data,"measuredOn");
        var clock=variables.input.requiredText(data,"measuredAt",5);
        if (!reFind("^([01][0-9]|2[0-3]):[0-5][0-9]$",clock)) variables.input.fail("Enter a valid reading time.");
        var device=variables.input.choice(data,"device","cuff,oximeter");
        var entry={"id":id,"measuredOn":day,"measuredAt":clock,"device":device};
        if (device=="cuff") {
            entry["systolic"]=variables.input.number(data,"systolic",1,999);
            entry["diastolic"]=variables.input.number(data,"diastolic",1,999);
        } else entry["spo2"]=variables.input.number(data,"spo2",0,100,-1);
        if (len(variables.input.field(data,"pulse"))) entry["pulse"]=variables.input.number(data,"pulse",1,999);
        var params=[day,clock,device,entry.systolic ?: -1,entry.diastolic ?: -1,structKeyExists(entry,"spo2") ? entry.spo2 : -1,entry.pulse ?: -1,userId,id];
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var previous=queryExecute("SELECT id FROM health_readings WHERE user_id=? AND id=?",[userId,id]);
            if (mode=="edit") {
                if (!previous.recordCount) variables.input.fail("Reading not found.",404);
                queryExecute("UPDATE health_readings SET measured_on=?,measured_at=?,device=?,systolic=NULLIF(?,-1),diastolic=NULLIF(?,-1),spo2=NULLIF(?,-1),pulse=NULLIF(?,-1) WHERE user_id=? AND id=?",params);
            } else if (!previous.recordCount) {
                queryExecute("INSERT INTO health_readings (measured_on,measured_at,device,systolic,diastolic,spo2,pulse,user_id,id) VALUES (?,?,?,NULLIF(?,-1),NULLIF(?,-1),NULLIF(?,-1),NULLIF(?,-1),?,?)",params);
            } else if (mode=="restore") return false;
            else variables.input.fail("Reading already saved. Reopen its history entry.",409);
        }
        return mode=="restore" ? true : entry;
    }

    function remove(required numeric userId,required struct data) {
        var id=variables.input.uuid(data,"id");
        queryExecute("DELETE FROM health_readings WHERE user_id=? AND id=?",[userId,id],{result:"local.removed"});
        if (!removed.recordCount) variables.input.fail("Reading not found.",404);
        return {"ok":true};
    }
}
