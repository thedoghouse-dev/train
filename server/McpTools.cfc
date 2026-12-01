component {
    variables.input = new Input();

    function definitions() {
        var paging = {
            "limit":{"type":"integer","minimum":1,"maximum":50,"description":"Page size, default 10."},
            "offset":{"type":"integer","minimum":0,"description":"Start at this position, default 0."}
        };
        var dates = duplicate(paging);
        for (var key in ["from","to"]) dates[key]={"type":"string","format":"date","description":"Inclusive date, YYYY-MM-DD."};
        var byExercise = duplicate(paging);
        byExercise["exercise"]={"type":"string","maxLength":100,"description":"Optional part of an exercise name."};
        var tools=[];
        for (var item in [
            ["list_workouts","List IDs and titles of completed workouts, newest first. Dates filter UTC finish dates. Timestamps are Unix milliseconds.",dates],
            ["get_workout","Read one completed workout with exercises, notes, raw sets and metrics. Weights are pounds, per dumbbell when indicated. Volume is lb × reps. Use an ID from list_workouts.",{"id":{"type":"string","description":"Workout UUID."}}],
            ["list_recovery","Read daily recovery entries, newest first. Sleep is in minutes, energy is 1–5 and soreness is 0–5.",dates],
            ["get_progress","Read Train exercise trends by setup and side, with values and source workouts from up to three sessions. Times are Unix milliseconds and weights are pounds.",byExercise],
            ["get_recommendations","Get Train's next working-set targets from synced sets and enabled equipment, recently trained exercises first. Each target has a side and reason. Read value in valueUnit and load in pounds using measurement (per_dumbbell, total or bodyweight). An absent value means establish a baseline. An absent load means no specific weight is confirmed. last is historical evidence.",byExercise]
        ]) {
            var schema={"type":"object","properties":item[3],"additionalProperties":false};
            if (item[1]=="get_workout") schema["required"]=["id"];
            arrayAppend(tools,{"name":item[1],"description":item[2],"inputSchema":schema,
                "annotations":{"readOnlyHint":true,"destructiveHint":false,"openWorldHint":false}});
        }
        return tools;
    }

    private function page(required array rows, required numeric offset, required numeric limit) {
        var endAt=min(arrayLen(rows),offset+limit);
        var result={"items":[],"total":arrayLen(rows)};
        for (var i=offset+1; i<=endAt; i++) arrayAppend(result.items,rows[i]);
        if (endAt<arrayLen(rows)) result["nextOffset"]=endAt;
        return result;
    }

    private function formula(required numeric userId) {
        return queryExecute("SELECT formula FROM user_settings WHERE user_id=?",[userId]).formula[1];
    }

    function read(required numeric userId,required string name,required struct args) {
        var schema={};
        for (var tool in definitions()) if (compare(name,tool.name)==0) schema=tool.inputSchema;
        if (structIsEmpty(schema)) variables.input.fail("Unknown read tool.");
        for (var key in args) {
            if (!structKeyExists(schema.properties,key)) variables.input.fail("Unknown tool argument.");
            var valueJSON=serializeJSON(args[key]);
            if (schema.properties[key].type=="integer" ? !reFind("^[0-9]+$",valueJSON) : left(valueJSON,1)!=chr(34))
                variables.input.fail("Invalid argument type.");
        }
        var offset=variables.input.number(args,"offset",0,2147483647);
        var limit=variables.input.number(args,"limit",1,50,10);
        var first=structKeyExists(args,"from") ? variables.input.calendarDay(args,"from") : "1000-01-01";
        var last=structKeyExists(args,"to") ? variables.input.calendarDay(args,"to") : "9999-12-31";
        if (compare(first,last)>0) variables.input.fail("The end date precedes the start date.");
        var rows=[];
        switch (name) {
            case "list_workouts":
                var day=createObject("java","java.time.LocalDate");
                for (var w in queryExecute("SELECT id,title,started_at,finished_at FROM workouts WHERE user_id=? AND status='completed'
                    AND finished_at>=? AND finished_at<? ORDER BY finished_at DESC,id",
                    [userId,day.parse(first).toEpochDay()*86400000,(day.parse(last).toEpochDay()+1)*86400000])) {
                    arrayAppend(rows,{"id":w.id,"title":w.title,"startedAt":val(w.started_at),"finishedAt":val(w.finished_at)});
                }
                break;
            case "get_workout":
                var id=variables.input.uuid(args,"id");
                var found=new Workouts().listWorkouts(userId,formula(userId),id);
                if (!arrayLen(found) || found[1].status!="completed") variables.input.fail("Completed workout not found.");
                return found[1];
            case "list_recovery":
                for (var r in new Recovery().listEntries(userId))
                    if (compare(r.loggedOn,first)>=0 && compare(r.loggedOn,last)<=0) arrayAppend(rows,r);
                break;
            case "get_recommendations":
                rows=recommendationRows(userId,variables.input.text(args,"exercise",100));
                break;
            case "get_progress":
                var filter=variables.input.text(args,"exercise",100);
                var calc=new Progress();
                var trends=calc.progression(calc.series(new Workouts().listWorkouts(userId,formula(userId))));
                var names={};
                for (var e in queryExecute("SELECT id,name FROM exercises WHERE user_id IS NULL OR user_id=?",[userId])) names[e.id]=e.name;
                for (var trend in trends) {
                    trend["exercise"]=names[trend.exerciseId];
                    if (!len(filter) || findNoCase(filter,trend.exercise)) arrayAppend(rows,trend);
                }
                rows.sort(function(a,b) {
                    var order=compareNoCase(a.exercise,b.exercise);
                    if (order) return order;
                    if (a.exerciseId!=b.exerciseId) return sgn(a.exerciseId-b.exerciseId);
                    return compare(a.variant,b.variant);
                });
                break;
        }
        return page(rows,offset,limit);
    }

    private function recommendationRows(required numeric userId, required string filter) {
        var catalog=new Catalog();
        var inventory=catalog.inventory(userId);
        var exercises=catalog.exercises(userId,inventory).filter(function(exercise) {
            return exercise.available && (!len(filter) || findNoCase(filter,exercise.name));
        });
        if (!arrayLen(exercises)) return [];
        var history=new Workouts().listWorkouts(userId,formula(userId));
        var targets=new Recommendations().forAccount(exercises,inventory,history);
        var units={reps:"reps",time:"seconds",distance:"meters"};
        var rows=[];
        for (var exercise in exercises) {
            var latest=0;
            for (var target in targets[exercise.id]) {
                if (structKeyExists(target,"last")) latest=max(latest,target.last.at);
            }
            arrayAppend(rows,{"exercise":exercise.name,"exerciseId":exercise.id,"measurement":exercise.measurement,
                "dumbbellCount":exercise.dumbbellCount,"valueUnit":units[exercise.tracking],
                "lastTrainedAt":latest,"targets":targets[exercise.id]});
        }
        rows.sort(function(a,b) {
            if (a.lastTrainedAt!=b.lastTrainedAt) return sgn(b.lastTrainedAt-a.lastTrainedAt);
            var order=compareNoCase(a.exercise,b.exercise);
            return order ? order : sgn(a.exerciseId-b.exerciseId);
        });
        return rows;
    }
}
