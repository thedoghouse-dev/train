component {
    // Inventory lists a specific weight per item, including for adjustable equipment.
    private function loadOptions(required struct exercise, required array inventory) {
        if (exercise.measurement=="bodyweight") return [0];
        var kinds = {};
        for (var requirement in exercise.equipment) {
            if (listFind("dumbbell,adjustable-dumbbell,kettlebell,barbell,plate,cable,band",requirement.type))
                kinds[requirement.type]=requirement.quantity;
        }
        var dumbbells = exercise.measurement=="per_dumbbell" || structKeyExists(kinds,"dumbbell") || structKeyExists(kinds,"adjustable-dumbbell");
        var count = dumbbells ? max(exercise.dumbbellCount,max(kinds["dumbbell"] ?: 0,kinds["adjustable-dumbbell"] ?: 0)) : 1;
        var kind = dumbbells ? "dumbbell" : "";
        var platedBar = structKeyExists(kinds,"barbell") && structKeyExists(kinds,"plate");
        for (var type in kinds) {
            if (dumbbells && listFind("dumbbell,adjustable-dumbbell",type)) continue;
            if (platedBar && type=="plate") continue;
            if (len(kind)) return [];
            kind=type;
            count=kinds[type];
        }
        if (!len(kind) || kind=="band") return [];
        var quantities = {};
        var adjustable = {};
        var plates = {};
        for (var stock in inventory) {
            if (!stock.enabled || stock.weight<=0) continue;
            var key = numberFormat(stock.weight,"0.00");
            if (stock.type=="plate") plates[key]=(plates[key] ?: 0)+stock.quantity;
            if (stock.type==kind || (dumbbells && stock.type=="adjustable-dumbbell")) {
                quantities[key]=(quantities[key] ?: 0)+stock.quantity;
                if (stock.type=="adjustable-dumbbell") adjustable[key]=(adjustable[key] ?: 0)+stock.quantity;
            }
        }
        var candidates = {};
        for (var weight in quantities) {
            if (quantities[weight]<count || (adjustable[weight] ?: 0)<(kinds["adjustable-dumbbell"] ?: 0)) continue;
            var load = val(weight)*(exercise.measurement=="total" ? count : 1);
            if (!platedBar && load<=100000) candidates[numberFormat(load,"0.00")]=load;
            if (kind=="barbell" && count==1) {
                for (var plate in plates) {
                    var used=max(2,2*ceiling((kinds["plate"] ?: 0)/2));
                    var loaded=load+used*val(plate);
                    if (plates[plate]>=used && loaded<=100000) candidates[numberFormat(loaded,"0.00")]=loaded;
                }
            }
        }
        var loads = structValueArray(candidates);
        arraySort(loads,"numeric");
        return loads;
    }

    private function nextTarget(required struct exercise, required array loads, required array samples, required string side) {
        var target = {"side":side,"reason":"baseline"};
        if (!arrayLen(loads)) {
            target.reason="unknownLoad";
            if (arrayLen(samples)) {
                target["last"]=samples[1];
                target.reason="matchResistance";
                target["value"]=samples[1].value;
            }
            return target;
        }
        target["load"]=loads[1];
        if (!arrayLen(samples)) return target;
        var latest=samples[1];
        target["last"]=latest;
        var index=arrayFind(loads,latest.load);
        if (!index) { target.reason="changedEquipment"; return target; }
        target.load=latest.load;
        target["value"]=latest.value;
        var previous=arrayLen(samples)>1 ? samples[2] : {};
        var comparable=structKeyExists(previous,"load") && previous.load==latest.load;
        if (latest.hard || (comparable && latest.value<previous.value)) {
            target.reason=latest.hard ? "effort" : "lower";
            return target;
        }
        if (exercise.tracking=="reps" && comparable && !previous.hard && min(previous.value,latest.value)>=12 &&
            index<arrayLen(loads) && loads[index+1]<=latest.load*1.2) {
            target.reason="increaseLoad";
            target.load=loads[index+1];
            target.value=8;
            return target;
        }
        target.reason="build";
        switch (exercise.tracking) {
            case "reps": target.value=min(1000,latest.value+1); break;
            case "time": target.value=min(86400,latest.value+5); break;
            case "distance": target.value=min(1000000,latest.value+min(5,max(0.01,round(latest.value*10)/100))); break;
        }
        if (target.value==latest.value) target.reason="repeat";
        return target;
    }

    function forAccount(required array exercises,required array inventory,required array workouts) {
        var catalog={};
        var options={};
        var history={};
        var output={};
        for (var exercise in exercises) {
            if (!exercise.available) continue;
            catalog[exercise.id]=exercise;
            options[exercise.id]=loadOptions(exercise,inventory);
        }
        var completed=workouts.filter(function(w) {return w.status=="completed";});
        completed.sort(function(a,b) { return a.finishedAt==b.finishedAt ? compare(b.id,a.id) : sgn(b.finishedAt-a.finishedAt); });
        for (var workout in completed) {
            var best={};
            for (var entry in workout.exercises) {
                var exercise=catalog[entry.exerciseId] ?: {};
                if (structIsEmpty(exercise) || entry.tracking!=exercise.tracking || entry.measurement!=exercise.measurement ||
                    entry.dumbbellCount!=exercise.dumbbellCount || entry.unilateral!=exercise.unilateral) continue;
                for (var set in entry.sets) {
                    if (set.kind!="working" || set.tested) continue;
                    var key=entry.exerciseId & ":" & set.side;
                    if (!structKeyExists(history,key)) history[key]=[];
                    if (arrayLen(history[key])>=2) continue;
                    var value=entry.tracking=="reps" ? set.reps : (entry.tracking=="time" ? set.seconds : set.meters);
                    var usable=arrayFind(options[entry.exerciseId],set.weight)>0;
                    var prior=best[key] ?: {};
                    var hard=(structKeyExists(set,"rir") && set.rir<=1) || (structKeyExists(set,"rpe") && set.rpe>=9);
                    if (structIsEmpty(prior) || (usable && !prior.usable) || (usable==prior.usable &&
                        (set.weight>prior.load || (set.weight==prior.load && value>prior.value)))) {
                        best[key]={"load":set.weight,"value":value,"hard":hard,"usable":usable,"workoutId":workout.id,"at":workout.finishedAt};
                    } else if (prior.load==set.weight && prior.value==value && hard) prior.hard=true;
                }
            }
            for (var key in best) arrayAppend(history[key],best[key]);
        }
        for (var id in catalog) {
            var exercise=catalog[id];
            output[id]=[];
            for (var side in (exercise.unilateral ? ["left","right"] : ["both"])) {
                arrayAppend(output[id],nextTarget(exercise,options[id],history[id & ":" & side] ?: [],side));
            }
        }
        return output;
    }
}
