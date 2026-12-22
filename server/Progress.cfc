component {
    function muscleSummary(required array workouts, struct latest={}) {
        var output = [];
        for (var workout in workouts) {
            if (workout.status != "completed") continue;
            var groups = {};
            for (var exercise in workout.exercises) {
                if (!arrayLen(exercise.sets)) continue;
                if (!structKeyExists(groups,exercise.muscle)) {
                    groups[exercise.muscle] = {"sets":0,"workingSets":0,"volume":0,"exercises":{}};
                }
                var group = groups[exercise.muscle];
                if (!structKeyExists(group.exercises,exercise.exerciseId)) {
                    group.exercises[exercise.exerciseId] = {"name":exercise.name,"sets":0};
                }
                var setCount = arrayLen(exercise.sets);
                group.exercises[exercise.exerciseId].sets += setCount;
                group.sets += setCount;
                for (var set in exercise.sets) {
                    group.volume += set.volume;
                    if (set.kind == "working") group.workingSets++;
                }
            }
            for (var muscle in groups) {
                var working = groups[muscle].workingSets;
                if (working && (!structKeyExists(latest,muscle) || workout.finishedAt > latest[muscle].at))
                    latest[muscle] = {"at":workout.finishedAt,"sets":working};
                structDelete(groups[muscle],"workingSets");
            }
            if (!structIsEmpty(groups)) arrayAppend(output,{"at":workout.finishedAt,"groups":groups});
        }
        return output;
    }

    function series(required array workouts) {
        var output = {};
        for (var workout in workouts) {
            if (workout.status != "completed") continue;
            var observations = {};
            for (var exercise in workout.exercises) {
                for (var set in exercise.sets) {
                    if (set.kind != "working") continue;
                    var variant = exercise.tracking & ":" & exercise.measurement & ":" & exercise.dumbbellCount & ":" & set.side;
                    var key = exercise.exerciseId & ":" & variant;
                    if (!structKeyExists(observations,key)) {
                        observations[key] = {"exerciseId":exercise.exerciseId,"variant":variant,
                            "point":{"at":workout.finishedAt,"workoutId":workout.id,"weights":{},"volume":0}};
                    }
                    var point = observations[key].point;
                    // Keep the result paired with its actual working load.
                    var result = exercise.tracking=="reps" ? set.reps : (exercise.tracking=="time" ? set.seconds : set.meters);
                    if (!structKeyExists(point,"topResult") || set.weight > (point.weight ?: 0)) point["topResult"] = result;
                    else if (set.weight == (point.weight ?: 0)) point.topResult = max(point.topResult,result);
                    if (set.reps > 0) {
                        point["reps"] = max(point.reps ?: 0,set.reps);
                        var weightKey = numberFormat(set.weight,"0.00");
                        point.weights[weightKey] = max(point.weights[weightKey] ?: 0,set.reps);
                    }
                    if (set.seconds > 0) point["duration"] = max(point.duration ?: 0,set.seconds);
                    if (set.meters > 0) point["distance"] = max(point.distance ?: 0,set.meters);
                    if (exercise.measurement != "bodyweight") point["weight"] = max(point.weight ?: 0,set.weight);
                    if (structKeyExists(set.estimated,"value") &&
                        (set.estimated.value > (point.estimated ?: 0) ||
                         (set.estimated.value == (point.estimated ?: 0) && !set.estimated.lowConfidence))) {
                        point["estimated"] = set.estimated.value;
                        point["lowConfidence"] = set.estimated.lowConfidence;
                    }
                    if (set.tested) point["tested"] = max(point.tested ?: 0,set.weight);
                    point.volume += set.volume;
                }
            }
            for (var item in structValueArray(observations)) {
                if (!structKeyExists(output,item.exerciseId)) output[item.exerciseId] = {};
                var exerciseSeries = output[item.exerciseId];
                if (!structKeyExists(exerciseSeries,item.variant)) exerciseSeries[item.variant] = [];
                arrayAppend(exerciseSeries[item.variant],item.point);
            }
        }
        return output;
    }

    function progression(required struct series) {
        var summaries = [];
        for (var exerciseId in series) {
            for (var variant in series[exerciseId]) {
                var points = duplicate(series[exerciseId][variant]);
                points.sort(function(a,b) {
                    return a.at==b.at ? compare(a.workoutId,b.workoutId) : sgn(a.at-b.at);
                });
                var recent = arraySlice(points,max(1,arrayLen(points)-2));
                var tracking = listFirst(variant,":");
                var sameLoad = true;
                var sameResult = true;
                var estimates = true;
                for (var point in recent) {
                    if ((point.weight ?: 0)!=(recent[1].weight ?: 0)) sameLoad = false;
                    if (point.topResult!=recent[1].topResult) sameResult = false;
                    if (!structKeyExists(point,"estimated") || point.lowConfidence) estimates = false;
                }
                var metric = sameLoad ? tracking : (sameResult ? "load" : (estimates ? "estimated" : "unmatched"));
                var evidence = [];
                var values = [];
                for (var point in recent) {
                    var sample = {"at":point.at,"workoutId":point.workoutId,"load":point.weight ?: 0,"result":point.topResult};
                    if (metric!="unmatched") {
                        sample["value"] = metric=="load" ? sample.load : (metric=="estimated" ? round(point.estimated*100)/100 : point.topResult);
                        arrayAppend(values,sample.value);
                    }
                    arrayAppend(evidence,sample);
                }
                var status = "insufficient";
                if (arrayLen(values)>=2) {
                    var latest = values[arrayLen(values)];
                    var previous = arraySlice(values,1,arrayLen(values)-1);
                    if (latest>arrayMax(previous)) status="improving";
                    else if (latest<arrayMin(previous)) status="lower";
                    else if (arrayLen(values)==3 && arrayMin(values)==arrayMax(values)) status="stalled";
                    else if (arrayLen(values)==3) status="mixed";
                }
                arrayAppend(summaries,{"exerciseId":val(exerciseId),"variant":variant,"metric":metric,"status":status,"sessions":evidence});
            }
        }
        return summaries;
    }
}
