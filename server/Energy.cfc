component {
    variables.input = new Input();
    variables.factors = {easy:1.375,active:1.55,vigorous:1.725};

    function save(required numeric userId, required struct data) {
        var fields = [];
        var params = [];
        if (structKeyExists(data,"activityLevel")) {
            arrayAppend(fields,"activity_level=?");
            arrayAppend(params,variables.input.choice(data,"activityLevel","easy,active,vigorous"));
        }
        if (structKeyExists(data,"baselineActivity")) {
            arrayAppend(fields,"baseline_activity=?");
            arrayAppend(params,variables.input.choice(data,"baselineActivity","easy,active,vigorous"));
        }
        if (structKeyExists(data,"bmrSex")) {
            arrayAppend(fields,"bmr_sex=NULLIF(?,'')");
            arrayAppend(params,len(variables.input.field(data,"bmrSex")) ? variables.input.choice(data,"bmrSex","male,female") : "");
        }
        if (structKeyExists(data,"basalKcal")) {
            arrayAppend(fields,"basal_kcal=NULLIF(?,0)");
            arrayAppend(params,len(variables.input.field(data,"basalKcal")) ? variables.input.number(data,"basalKcal",1,20000) : 0);
        }
        if (!arrayLen(fields)) variables.input.fail("Select an activity level or provide a basal rate.");
        arrayAppend(params,userId);
        queryExecute("UPDATE user_settings SET " & arrayToList(fields) & " WHERE user_id=?",params);
        return {"ok":true};
    }

    private function localZone() {
        var headers = getHttpRequestData(false).headers;
        var name = headers["X-Training-Time-Zone"] ?: "";
        var zones = createObject("java","java.time.ZoneId");
        if (zones.getAvailableZoneIds().contains(name)) return zones.of(name);
        var offset = headers["X-Training-UTC-Offset"] ?: "0";
        if (!reFind("^-?[0-9]{1,3}$",offset) || abs(val(offset))>840) offset=0;
        return createObject("java","java.time.ZoneOffset").ofTotalSeconds(javaCast("int",val(offset)*60));
    }

    private function workoutBreakdown(history, dayStart, untilTime, kg) {
        var windows = [];
        var rows = [];
        for (var workout in history) {
            if (workout.status!="completed" || workout.finishedAt<=dayStart || workout.startedAt>=untilTime) continue;
            arrayAppend(rows,{"id":workout.id,"title":workout.title,"countedMs":0,"kcal":0});
            var rowIndex = arrayLen(rows);
            var untimedMs = 0;
            for (var exercise in workout.exercises) {
                for (var loggedSet in exercise.sets) {
                    // A strength set has up to three minutes including recovery.
                    // A timed effort uses its recorded duration when longer.
                    var allowance = max(180,val(loggedSet.seconds ?: 0))*1000;
                    var at = val(loggedSet.performedAt ?: 0);
                    if (at<=0) { untimedMs+=allowance; continue; }
                    var last = min(at,min(workout.finishedAt,untilTime));
                    var first = max(max(dayStart,workout.startedAt),at-allowance);
                    if (last>first) arrayAppend(windows,[first,last,rowIndex]);
                }
            }
            if (untimedMs) {
                var last = min(workout.finishedAt,untilTime);
                var first = max(max(dayStart,workout.startedAt),workout.finishedAt-untimedMs);
                if (last>first) arrayAppend(windows,[first,last,rowIndex]);
            }
        }
        arraySort(windows,function(a,b){ return a[1]==b[1] ? sgn(a[3]-b[3]) : sgn(a[1]-b[1]); });
        var duration = 0;
        var coveredUntil = dayStart;
        for (var span in windows) {
            var counted = max(0,span[2]-max(coveredUntil,span[1]));
            rows[span[3]].countedMs += counted;
            coveredUntil = max(coveredUntil,span[2]);
        }
        var kcal = 0;
        for (var row in rows) {
            duration += row.countedMs;
            var cumulativeKcal = round(duration/3600000 * 3.5 * kg);
            row.kcal = cumulativeKcal-kcal;
            kcal = cumulativeKcal;
        }
        return {"rows":rows,"hours":duration/3600000,"kcal":kcal};
    }

    function estimate(required struct prefs, required array measurements, required array history) {
        var kg = 0;
        var heightCm = 0;
        for (var entry in measurements) {
            if (!kg && (entry.weightLb ?: 0)>0) kg=entry.weightLb*0.45359237;
            if (!heightCm && (entry.heightIn ?: 0)>0) heightCm=entry.heightIn*2.54;
            if (kg && heightCm) break;
        }
        var bmr = 0;
        if (kg && heightCm && val(prefs.age ?: 0)>0 && len(prefs.bmrSex ?: "")) {
            bmr = max(0,10*kg + 6.25*heightCm - 5*prefs.age + (prefs.bmrSex=="male" ? 5 : -161));
        }
        var basal = bmr ? bmr : prefs.basalKcal;
        var source = bmr ? "Mifflin-St Jeor" : "manual";
        if (!basal) {
            source = "body composition";
            for (var entry in measurements) {
                if ((entry.weightLb ?: 0)>0 && (entry.bodyFatPct ?: 0)>0 && entry.bodyFatPct<100) {
                    var leanKg = entry.weightLb * 0.45359237 * (1-entry.bodyFatPct/100);
                    basal = 500 + 22 * leanKg;
                    break;
                }
            }
        }
        var factor = variables.factors[prefs.baselineActivity];
        var zone = localZone();
        var instant = createObject("java","java.time.Instant").now();
        var day = instant.atZone(zone).toLocalDate();
        var exercise = workoutBreakdown(history,day.atStartOfDay(zone).toInstant().toEpochMilli(),instant.toEpochMilli(),kg);
        var remaining = max(0,1-exercise.hours/24);
        var baseline = round(basal*factor);
        var result = {"day":day.toString(),"bmr":round(bmr),"basal":round(basal),"baseline":baseline,"factor":factor,
            "source":source,"total":0,"needsWorkoutWeight":exercise.hours>0 && !kg,
            "normalDay":round(baseline*remaining),"workoutKcal":exercise.kcal,"workoutBreakdown":exercise.rows};
        if (!basal) {
            result.source="activity reference";
            result["baselineRange"]=[round(1290*factor/100)*100,round(1745*factor/100)*100];
        }
        if (basal) {
            result["restingKcal"]=min(result.basal,result.normalDay);
            result["dailyActivity"]=result.normalDay-result.restingKcal;
            result.total=result.normalDay+exercise.kcal;
        } else {
            result["normalDayRange"]=[round(result.baselineRange[1]*remaining),round(result.baselineRange[2]*remaining)];
            result["restingRange"]=[min(1290,result.normalDayRange[1]),min(1745,result.normalDayRange[2])];
            result["dailyActivityRange"]=[result.normalDayRange[1]-result.restingRange[1],result.normalDayRange[2]-result.restingRange[2]];
            result["referenceRange"]=[result.normalDayRange[1]+exercise.kcal,result.normalDayRange[2]+exercise.kcal];
        }
        return result;
    }
}
