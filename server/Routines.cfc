component {
    variables.input = new Input();
    variables.catalog = new Catalog();

    function targets(required struct data, required struct exercise) {
        var input = variables.input;
        var repsMin = exercise.tracking == "reps" ? input.number(data,"repsMin",0,1000) : 0;
        var repsMax = exercise.tracking == "reps" ? input.number(data,"repsMax",0,1000,repsMin) : 0;
        if (repsMin && !repsMax) repsMax = repsMin;
        if (repsMax && !repsMin) repsMin = repsMax;
        if (repsMax < repsMin) input.fail("Maximum reps must be at least the minimum.");
        var weight = exercise.measurement == "bodyweight" ? -1 : input.number(data,"weight",-1,100000,-1,2);
        if (weight < 0 && weight != -1) input.fail("Target weight must be zero or greater.");
        return {
            "sets":input.number(data,"sets",1,100,3),"repsMin":repsMin,"repsMax":repsMax,
            "weight":weight,
            "restSeconds":input.number(data,"restSeconds",0,3600,90),
            "rir":exercise.tracking == "reps" ? input.number(data,"rir",-1,10,-1) : -1
        };
    }

    function listRoutines(required numeric userId) {
        var routines = [];
        var byId = {};
        for (var row in queryExecute("SELECT id,name,category FROM workout_templates WHERE user_id=? ORDER BY name,id",[userId])) {
            var routine = {"id":val(row.id),"name":row.name,"category":row.category,"weekday":-1,"weekdays":[],"exercises":[]};
            byId[row.id] = routine;
            arrayAppend(routines,routine);
        }
        for (var day in queryExecute("SELECT template_id,weekday FROM routine_days WHERE user_id=? ORDER BY weekday",[userId])) {
            var assigned = byId[day.template_id];
            if (!arrayLen(assigned.weekdays)) assigned.weekday = val(day.weekday);
            arrayAppend(assigned.weekdays,val(day.weekday));
        }
        for (var row in queryExecute("SELECT e.*,IFNULL(e.reps_min,0) AS min_reps,IFNULL(e.reps_max,0) AS max_reps,
                IFNULL(e.weight_lb,-1) AS weight,IFNULL(e.rest_seconds,90) AS rest_time,IFNULL(e.rir,-1) AS effort
            FROM workout_template_exercises e JOIN workout_templates t ON t.id=e.template_id
            WHERE t.user_id=? ORDER BY e.position",[userId])) {
            arrayAppend(byId[row.template_id].exercises,{"exerciseId":val(row.exercise_id),"sets":val(row.sets),
                "repsMin":val(row.min_reps),"repsMax":val(row.max_reps),"weight":val(row.weight),
                "restSeconds":val(row.rest_time),"rir":val(row.effort),"notes":row.notes ?: ""});
        }
        return routines;
    }

    function save(required numeric userId, required struct data, boolean restoring=false) {
        var input = variables.input;
        var id = input.number(data,"id",0,9007199254740991);
        var name = input.requiredText(data,"name",100);
        var category = input.choice(data,"category","full,upper,lower,push,pull,custom","custom");
        var hasDay = structKeyExists(data,"weekday");
        var hasDays = structKeyExists(data,"weekdays");
        var days = [];
        if (hasDays) {
            for (var value in input.items(data,"weekdays",7)) {
                var day = input.number({"value":value},"value",0,6);
                if (!arrayFind(days,day)) arrayAppend(days,day);
            }
        } else if (hasDay) {
            var legacyDay = input.number(data,"weekday",-1,6,-1);
            if (legacyDay >= 0) arrayAppend(days,legacyDay);
        }
        var entries = input.items(data,"exercises",60);
        if (!arrayLen(entries)) input.fail("Add at least one exercise to the routine.");
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            if (id) {
                if (!queryExecute("SELECT id FROM workout_templates WHERE id=? AND user_id=? FOR UPDATE",[id,userId]).recordCount) {
                    input.fail("Routine not found.",404);
                }
                queryExecute("UPDATE workout_templates SET name=?,category=? WHERE id=? AND user_id=?",[name,category,id,userId]);
                queryExecute("DELETE FROM workout_template_exercises WHERE template_id=?",[id]);
            } else {
                queryExecute("INSERT INTO workout_templates (user_id,name,category) VALUES (?,?,?)",
                    [userId,name,category],{result:"local.created"});
                id = val(created.generatedKey);
            }
            if (hasDays || hasDay) {
                var oldDays = queryExecute("SELECT weekday FROM routine_days WHERE user_id=? AND template_id=? ORDER BY weekday",[userId,id]);
                // Older clients send only the first visible day when editing other fields.
                if (hasDays || !oldDays.recordCount || !arrayLen(days) || days[1] != oldDays.weekday[1]) {
                    queryExecute("DELETE FROM routine_days WHERE user_id=? AND template_id=?",[userId,id]);
                    for (var selectedDay in days) {
                        var insertDay = "INSERT INTO routine_days (user_id,weekday,template_id) VALUES (?,?,?)";
                        queryExecute(insertDay & (restoring ? " ON DUPLICATE KEY UPDATE template_id=template_id" :
                            " ON DUPLICATE KEY UPDATE template_id=VALUES(template_id)"),[userId,selectedDay,id]);
                    }
                }
            }
            for (var i=1; i <= arrayLen(entries); i++) {
                var item = input.object(entries[i]);
                var exerciseId = input.number(item,"exerciseId",1,9007199254740991);
                var exercise = variables.catalog.snapshot(variables.catalog.findExercise(userId,exerciseId));
                // Saved targets can predate changes to a custom exercise's tracking mode.
                var target = targets(item,restoring ? {tracking:"reps",measurement:"total"} : exercise);
                queryExecute("INSERT INTO workout_template_exercises
                    (template_id,exercise_id,position,sets,reps_min,reps_max,weight_lb,rest_seconds,rir,notes)
                    VALUES (?,?,?,?,NULLIF(?,0),NULLIF(?,0),NULLIF(?,-1),?,NULLIF(?,-1),?)",
                    [id,exerciseId,i,target.sets,target.repsMin,target.repsMax,target.weight,
                        target.restSeconds,target.rir,input.text(item,"notes",4000)]);
            }
        }
        return {"id":id};
    }

    function remove(required numeric userId, required numeric id) {
        queryExecute("DELETE FROM workout_templates WHERE user_id=? AND id=?",[userId,id]);
        return {"ok":true};
    }
}
