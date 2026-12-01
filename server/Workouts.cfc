component {
    variables.input = new Input();
    variables.catalog = new Catalog();
    variables.training = new Training();
    variables.routines = new Routines();

    function listWorkouts(required numeric userId, required string formula, string workoutId="") {
        var params=len(workoutId) ? [userId,workoutId] : [userId];
        var childFilter=len(workoutId) ? " AND workout_id=?" : "";
        var rows = queryExecute("SELECT id,version,title,status,started_at,IFNULL(finished_at,0) AS finished_at,notes
            FROM workouts WHERE user_id=?" & (len(workoutId) ? " AND id=?" : "") & " ORDER BY started_at DESC,id", params);
        var exercises = queryExecute("SELECT * FROM workout_exercises WHERE user_id=?" & childFilter & " ORDER BY position", params);
        var sets = queryExecute("SELECT * FROM workout_sets WHERE user_id=?" & childFilter & " ORDER BY position", params);
        var workoutMap = {};
        var exerciseMap = {};
        var output = [];
        for (var row in rows) {
            var workout = {"id":row.id,"version":row.version,"title":row.title,"status":row.status,
                "startedAt":val(row.started_at),"finishedAt":val(row.finished_at),"notes":row.notes,"exercises":[],"volume":0};
            workoutMap[row.id] = workout;
            arrayAppend(output,workout);
        }
        for (var row in exercises) {
            var entry = variables.catalog.snapshot(row);
            entry["id"] = row.id;
            entry["exerciseId"] = row.exercise_id;
            entry["notes"] = row.notes;
            entry["plan"] = savedPlan(row);
            entry["sets"] = [];
            exerciseMap[row.workout_id & ":" & row.id] = entry;
            arrayAppend(workoutMap[row.workout_id].exercises,entry);
        }
        for (var row in sets) {
            var entry = exerciseMap[row.workout_id & ":" & row.entry_id];
            var set = {"kind":row.kind,"side":row.side,"weight":row.weight_lb,"reps":row.reps,"seconds":row.seconds,
                "meters":row.meters,"tested":row.tested == 1};
            if (val(row.performed_at ?: 0)) set["performedAt"] = val(row.performed_at);
            if (isNumeric(row.rir ?: "")) set["rir"] = val(row.rir);
            if (isNumeric(row.rpe ?: "")) set["rpe"] = val(row.rpe);
            if (len(row.tempo ?: "")) set["tempo"] = row.tempo;
            structAppend(set,variables.training.metrics(entry,set,formula));
            workoutMap[row.workout_id].volume += set.volume;
            arrayAppend(entry.sets,set);
        }
        return output;
    }

    private function savedPlan(required struct row) {
        if (!val(row.target_sets ?: 0)) return {};
        return {"sets":val(row.target_sets),"repsMin":val(row.target_reps_min ?: 0),
            "repsMax":val(row.target_reps_max ?: 0),
            "weight":isNumeric(row.target_weight_lb ?: "") ? val(row.target_weight_lb) : -1,
            "restSeconds":val(row.target_rest_seconds),
            "rir":isNumeric(row.target_rir ?: "") ? val(row.target_rir) : -1};
    }

    function listRecords(required numeric userId) {
        var rows = queryExecute("SELECT * FROM personal_records WHERE user_id=? ORDER BY achieved_at DESC,category,exercise_id",
            [userId], {returnType:"array"});
        return rows.map(function(row) {
            return {"exerciseId":row.exercise_id,"workoutId":row.workout_id,"category":row.category,
                "scope":row.scope_key,"value":row.value,"achievedAt":val(row.achieved_at)};
        });
    }

    function updateRecords(required numeric userId, required string formula) {
        var workouts = listWorkouts(userId,formula);
        workouts.sort(function(a,b) { return sgn(a.finishedAt-b.finishedAt); });
        var records = variables.training.bestRecords(workouts);
        queryExecute("DELETE FROM personal_records WHERE user_id=?",[userId]);
        for (var record in records) {
            queryExecute("INSERT INTO personal_records
                (user_id,workout_id,exercise_id,category,scope_key,value,achieved_at) VALUES (?,?,?,?,?,?,?)",
                [userId,record.workoutId,record.exerciseId,record.category,record.scope,record.value,record.achievedAt]);
        }
        return records;
    }

    private function normalizeSet(required struct inputSet, required struct exercise) {
        var input = variables.input;
        var reps = exercise.tracking == "reps" ? input.number(inputSet,"reps",1,1000,1) : 0;
        var weight = exercise.measurement != "bodyweight" ? input.number(inputSet,"weight",0,100000,0,2) : 0;
        var kind = input.choice(inputSet,"kind","working,warmup","working");
        var tested = input.flag(inputSet,"tested");
        if (tested && (!exercise.estimate || reps != 1 || weight <= 0 || kind != "working")) {
            input.fail("A tested max must be a weighted working single for an eligible exercise.");
        }
        var rir = -1;
        var rpe = -1;
        var tempo = "";
        if (len(input.text(inputSet,"rpe",20))) rpe = input.number(inputSet,"rpe",1,10,1,1);
        if (exercise.tracking == "reps") {
            if (len(input.text(inputSet,"rir",20))) rir = input.number(inputSet,"rir",0,10);
            tempo = ucase(input.text(inputSet,"tempo",7));
            if (len(tempo) && !reFind("^[0-9]-[0-9]-[0-9X]-[0-9]$",tempo)) {
                input.fail("Use four tempo counts separated by hyphens, such as 3-1-1-0.");
            }
        }
        return {"reps":reps,"weight":weight,"kind":kind,"tested":tested,
            "performedAt":input.number(inputSet,"performedAt",0,4102444800000),
            "rir":rir,"rpe":rpe,"tempo":tempo,
            "side":exercise.unilateral ? input.choice(inputSet,"side","left,right") : "both",
            "seconds":exercise.tracking == "time" ? input.number(inputSet,"seconds",1,86400,1) : 0,
            "meters":exercise.tracking == "distance" ? input.number(inputSet,"meters",0.01,1000000,1,2) : 0};
    }

    function preview(required numeric userId, required struct data, required string formula) {
        var exerciseId = variables.input.number(data,"exerciseId",1,9007199254740991);
        var exercise = variables.catalog.snapshot(variables.catalog.findExercise(userId,exerciseId));
        var workoutId = variables.input.text(data,"workoutId",36);
        var entryId = variables.input.text(data,"entryId",36);
        if (len(workoutId) && len(entryId)) {
            var snapshots = queryExecute("SELECT * FROM workout_exercises WHERE user_id=? AND workout_id=? AND id=? AND exercise_id=?",
                [userId,workoutId,entryId,exerciseId], {returnType:"array"});
            if (arrayLen(snapshots)) exercise = variables.catalog.snapshot(snapshots[1]);
        }
        return variables.training.metrics(exercise,normalizeSet(variables.input.object(data.set),exercise),formula);
    }

    private function backupSnapshot(required struct entry) {
        var input = variables.input;
        var muscle = input.requiredText(entry,"muscle",24);
        if (!queryExecute("SELECT id FROM muscle_groups WHERE id=?",[muscle]).recordCount) input.fail("Unknown snapshot muscle.");
        var tracking = input.choice(entry,"tracking","reps,time,distance");
        var measurement = input.choice(entry,"measurement","bodyweight,total,per_dumbbell");
        return {"name":input.requiredText(entry,"name",100),"muscle":muscle,"tracking":tracking,"measurement":measurement,
            "unilateral":input.flag(entry,"unilateral"),"estimate":input.flag(entry,"estimate") && tracking=="reps" && measurement!="bodyweight",
            "dumbbellCount":input.number(entry,"dumbbellCount",0,2)};
    }

    function save(required numeric userId, required struct data, required string payloadHash, boolean restoring=false) {
        var input = variables.input;
        var id = input.uuid(data,"id");
        var version = input.number(data,"version",0,2147483647);
        var status = input.choice(data,"status","active,paused,completed");
        var title = input.requiredText(data,"title",100);
        var notes = input.text(data,"notes",4000);
        var startedAt = input.number(data,"startedAt",1,4102444800000);
        var finishedAt = status == "completed" ? input.number(data,"finishedAt",startedAt,4102444800000) : 0;
        var entries = input.items(data,"exercises",60);
        var output = {"id":id,"version":version+1,"newRecords":[]};
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var old = queryExecute("SELECT version,payload_hash,status FROM workouts WHERE user_id=? AND id=?",
                [userId,id]);
            if (old.recordCount && compareNoCase(old.payload_hash[1],payloadHash)==0) {
                output["version"] = old.version[1];
                return output;
            }
            if ((!old.recordCount && version != 0) || (old.recordCount && version != old.version[1])) {
                input.fail("This workout changed on another device. Your edits are still saved locally.",409);
            }
            if (old.recordCount && old.status[1]=="completed" && status!="completed") input.fail("Completed workouts stay in history.");
            if (status!="completed" && queryExecute("SELECT id FROM workouts WHERE user_id=? AND open_slot=1 AND id<>?",
                [userId,id]).recordCount) input.fail("Finish the other active workout first.",409);

            var originalEntries = {};
            if (old.recordCount) {
                if (!structKeyExists(data,"setTimeVersion") && queryExecute("SELECT 1 FROM workout_sets WHERE user_id=? AND workout_id=? AND performed_at IS NOT NULL LIMIT 1",[userId,id]).recordCount) {
                    input.fail("Refresh Train to edit a workout with recorded set times.",409);
                }
                for (var row in queryExecute("SELECT * FROM workout_exercises WHERE user_id=? AND workout_id=?", [userId,id])) {
                    originalEntries[row.id] = row;
                }
                queryExecute("UPDATE workouts SET version=?,payload_hash=?,title=?,status=?,started_at=?,finished_at=NULLIF(?,0),notes=?
                    WHERE user_id=? AND id=?",
                    [output.version,payloadHash,title,status,startedAt,finishedAt,notes,userId,id]);
                queryExecute("DELETE FROM workout_exercises WHERE user_id=? AND workout_id=?",[userId,id]);
            } else {
                queryExecute("INSERT INTO workouts (version,payload_hash,title,status,started_at,finished_at,notes,user_id,id)
                    VALUES (?,?,?,?,?,NULLIF(?,0),?,?,?)",
                    [output.version,payloadHash,title,status,startedAt,finishedAt,notes,userId,id]);
            }
            var entryIds = {};
            var setCount = 0;
            for (var position=1; position <= arrayLen(entries); position++) {
                var entry = input.object(entries[position]);
                var entryId = input.uuid(entry,"id");
                if (structKeyExists(entryIds,entryId)) input.fail("Duplicate exercise entry.");
                entryIds[entryId] = true;
                var exerciseId = input.number(entry,"exerciseId",1,9007199254740991);
                var row = originalEntries[entryId] ?: {};
                var target = {};
                if (!structKeyExists(row,"exercise_id") || row.exercise_id != exerciseId) {
                    row = variables.catalog.findExercise(userId,exerciseId);
                } else {
                    target = savedPlan(row);
                }
                var snap = variables.catalog.snapshot(row);
                if (restoring) snap = backupSnapshot(entry);
                if (structKeyExists(entry,"plan")) {
                    var requested = input.object(entry.plan);
                    target = structIsEmpty(requested) ? {} : variables.routines.targets(requested,snap);
                }
                queryExecute("INSERT INTO workout_exercises
                    (user_id,workout_id,id,exercise_id,position,name,muscle_id,tracking,unilateral,measurement,dumbbell_count,estimate,notes,
                        target_sets,target_reps_min,target_reps_max,target_weight_lb,target_rest_seconds,target_rir)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),NULLIF(?,-1),NULLIF(?,-1),NULLIF(?,-1))",
                    [userId,id,entryId,exerciseId,position,snap.name,snap.muscle,snap.tracking,snap.unilateral ? 1 : 0,
                        snap.measurement,snap.dumbbellCount,snap.estimate ? 1 : 0,input.text(entry,"notes",4000),
                        target.sets ?: 0,target.repsMin ?: 0,target.repsMax ?: 0,target.weight ?: -1,target.restSeconds ?: -1,target.rir ?: -1]);
                var sets = input.items(entry,"sets",100);
                for (var index=1; index <= arrayLen(sets); index++) {
                    var set = normalizeSet(input.object(sets[index]),snap);
                    queryExecute("INSERT INTO workout_sets
                        (user_id,workout_id,entry_id,position,side,kind,weight_lb,reps,seconds,meters,tested,rir,rpe,tempo,performed_at)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,NULLIF(?,-1),NULLIF(?,-1),NULLIF(?,''),NULLIF(?,0))",
                        [userId,id,entryId,index,set.side,set.kind,set.weight,set.reps,set.seconds,set.meters,set.tested ? 1 : 0,
                            set.rir,set.rpe,set.tempo,set.performedAt]);
                    setCount++;
                }
            }
            if (status=="completed" && !setCount) input.fail("Log at least one set before finishing.");
            if (status=="completed" && !restoring) {
                var oldRecords = {};
                for (var record in listRecords(userId)) oldRecords[recordKey(record)] = record.value;
                var formula = queryExecute("SELECT formula FROM user_settings WHERE user_id=?",[userId]).formula[1];
                for (var record in updateRecords(userId,formula)) {
                    if (record.workoutId == id && record.value > (oldRecords[recordKey(record)] ?: 0)) {
                        arrayAppend(output.newRecords,record);
                    }
                }
            }
        }
        return output;
    }

    function cancelSession(required numeric userId, required struct data) {
        var id = variables.input.uuid(data,"id");
        var version = variables.input.number(data,"version",1,2147483647);
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var sessionRow = queryExecute("SELECT status,version FROM workouts WHERE user_id=? AND id=?",[userId,id]);
            if (sessionRow.recordCount) {
                if (sessionRow.status[1]=="completed" || sessionRow.version[1]!=version)
                    variables.input.fail("This session changed. Refresh and review it before canceling.",409);
                queryExecute("DELETE FROM workouts WHERE user_id=? AND id=?",[userId,id]);
            }
        }
        return {"ok":true};
    }

    function removeLogged(required numeric userId, required struct data) {
        var input = variables.input;
        var id = input.uuid(data,"id");
        var entryId = input.uuid(data,"entryId");
        var version = input.number(data,"version",1,2147483647);
        var position = input.number(data,"position",0,100,-1);
        var entryParams = [userId,id,entryId];
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var workout = queryExecute("SELECT version FROM workouts WHERE user_id=? AND id=? AND status='completed'",[userId,id]);
            if (!workout.recordCount || workout.version[1] != version) input.fail("The session changed. Refresh and review the entry again.",409);
            if (!queryExecute("SELECT id FROM workout_exercises WHERE user_id=? AND workout_id=? AND id=?",entryParams).recordCount)
                input.fail("Exercise entry unavailable.",404);
            if (position) {
                var setParams = [userId,id,entryId,position];
                if (!queryExecute("SELECT position FROM workout_sets WHERE user_id=? AND workout_id=? AND entry_id=? AND position=?",setParams).recordCount)
                    input.fail("Set unavailable.",404);
                queryExecute("DELETE FROM workout_sets WHERE user_id=? AND workout_id=? AND entry_id=? AND position=?",setParams);
                queryExecute("UPDATE workout_sets SET position=position-1 WHERE user_id=? AND workout_id=? AND entry_id=? AND position>? ORDER BY position",setParams);
            }
            if (!position || !queryExecute("SELECT 1 FROM workout_sets WHERE user_id=? AND workout_id=? AND entry_id=? LIMIT 1",entryParams).recordCount)
                queryExecute("DELETE FROM workout_exercises WHERE user_id=? AND workout_id=? AND id=?",entryParams);
            if (queryExecute("SELECT 1 FROM workout_sets WHERE user_id=? AND workout_id=? LIMIT 1",[userId,id]).recordCount)
                queryExecute("UPDATE workouts SET version=version+1,payload_hash=? WHERE user_id=? AND id=?",[hash(createUUID(),"SHA-256"),userId,id]);
            else
                queryExecute("DELETE FROM workouts WHERE user_id=? AND id=?",[userId,id]);
            var formula = queryExecute("SELECT formula FROM user_settings WHERE user_id=?",[userId]).formula[1];
            updateRecords(userId,formula);
        }
        return {"ok":true};
    }

    private function recordKey(required struct record) {
        return record.exerciseId & ":" & record.category & ":" & record.scope;
    }
}
