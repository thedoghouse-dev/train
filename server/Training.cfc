component {
    function estimate(required numeric weight, required numeric reps, required string formula) {
        if (weight <= 0 || reps < 1 || reps != fix(reps)) return {};
        if (!listFind("epley,brzycki,lombardi,oconner", formula)) return {};
        if (reps > (formula == "brzycki" ? 36 : 30)) return {};
        var value = weight;
        if (reps > 1) {
            switch (formula) {
                case "epley": value = weight * (1 + reps / 30); break;
                case "brzycki": value = weight * 36 / (37 - reps); break;
                case "lombardi": value = weight * reps ^ 0.10; break;
                case "oconner": value = weight * (1 + 0.025 * reps); break;
            }
        }
        return {"value": round(value * 10000) / 10000, "lowConfidence": reps > 10};
    }

    function metrics(required struct exercise, required struct set, required string formula) {
        var load = set.weight * (exercise.measurement == "per_dumbbell" ? exercise.dumbbellCount : 1);
        var canEstimate = exercise.estimate && exercise.tracking == "reps" && set.kind == "working";
        return {
            "load": load,
            "volume": load * set.reps,
            "estimated": canEstimate && !set.tested ? estimate(set.weight, set.reps, formula) : {}
        };
    }

    function available(required array requirements, required struct inventory) {
        for (var item in requirements) {
            var quantity = inventory[item.type] ?: 0;
            if (item.type == "dumbbell") quantity += inventory["adjustable-dumbbell"] ?: 0;
            if (item.type == "bench") quantity += inventory["adjustable-bench"] ?: 0;
            if (item.type == "bench" || item.type == "adjustable-bench") quantity += inventory["decline-bench"] ?: 0;
            if (quantity < item.quantity) return false;
        }
        return true;
    }

    function bestRecords(required array workouts) {
        var records = {};
        for (var workout in workouts) {
            if (workout.status != "completed") continue;
            var totals = {};
            for (var exercise in workout.exercises) {
                var volumeKey = exercise.exerciseId & ":" & exercise.measurement & ":" & exercise.dumbbellCount;
                if (!structKeyExists(totals, volumeKey)) totals[volumeKey] = {"exercise": exercise, "value": 0};
                for (var set in exercise.sets) {
                    if (set.kind != "working") continue;
                    var scopeKey = exercise.measurement & ":" & exercise.dumbbellCount & ":" & set.side;
                    if (set.weight > 0 && set.reps > 0) {
                        record(records, workout, exercise, "weight", scopeKey, set.weight);
                        record(records, workout, exercise, "set_volume", scopeKey, set.volume);
                        if (set.tested) record(records, workout, exercise, "actual_1rm", scopeKey, set.weight);
                    }
                    if (set.reps > 0) record(records, workout, exercise, "reps", scopeKey & ":" & numberFormat(set.weight, "0.00"), set.reps);
                    if (set.seconds > 0) record(records, workout, exercise, "duration", set.side, set.seconds);
                    if (structKeyExists(set.estimated, "value")) {
                        record(records, workout, exercise, "estimated_1rm", scopeKey, set.estimated.value);
                    }
                    totals[volumeKey].value += set.volume;
                }
            }
            for (var key in totals) {
                var total = totals[key];
                record(records, workout, total.exercise, "session_volume", listRest(key, ":"), total.value);
            }
        }
        var output = structValueArray(records);
        output.sort(function(a,b) {
            return sgn(b.achievedAt - a.achievedAt);
        });
        return output;
    }

    private function record(required struct records, required struct workout, required struct exercise,
        required string category, required string scopeKey, required numeric value) {
        if (value <= 0) return;
        var key = exercise.exerciseId & ":" & category & ":" & scopeKey;
        if (!structKeyExists(records, key) || value > records[key].value) {
            records[key] = {
                "exerciseId": exercise.exerciseId, "workoutId": workout.id,
                "category": category, "scope": scopeKey, "value": value,
                "achievedAt": workout.finishedAt
            };
        }
    }
}
