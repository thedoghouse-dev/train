component {
    variables.input = new Input();

    private function remap(required struct entry, required struct ids) {
        var old = variables.input.number(entry,"exerciseId",1,9007199254740991);
        if (!structKeyExists(ids,old)) variables.input.fail("Backup references an unknown exercise.");
        entry.exerciseId = ids[old];
    }

    // Consume each matching row once so identical inventory items and routines retain their multiplicity.
    private function matchRow(required array rows, required struct item, required string fields) {
        for (var i=1; i<=arrayLen(rows); i++) {
            var same = true;
            for (var key in listToArray(fields)) {
                if (!structKeyExists(item,key) || !equivalent(rows[i][key],item[key])) { same=false; break; }
            }
            if (same) {
                var id = rows[i].id;
                arrayDeleteAt(rows,i);
                return id;
            }
        }
        return 0;
    }

    private function equivalent(required any a, required any b) {
        if (isArray(a)) {
            if (!isArray(b) || arrayLen(a)!=arrayLen(b)) return false;
            for (var i=1;i<=arrayLen(a);i++) if (!equivalent(a[i],b[i])) return false;
            return true;
        }
        if (isStruct(a)) {
            if (!isStruct(b) || structCount(a)!=structCount(b)) return false;
            for (var k in a) if (!structKeyExists(b,k) || !equivalent(a[k],b[k])) return false;
            return true;
        }
        return isSimpleValue(b) && compare(toString(a),toString(b))==0;
    }

    function restore(required numeric userId, required struct data) {
        var input = variables.input;
        if (input.text(data,"format",40)!="lift-log-backup" || input.number(data,"version",1,1)!=1)
            input.fail("Choose a supported Train JSON backup.");
        for (var key in ["equipment","exercises","workouts","routines","measurements"]) {
            if (!structKeyExists(data,key) || !isArray(data[key])) input.fail("Missing backup collection: " & key);
            for (var row in data[key]) input.object(row);
        }
        if (!structKeyExists(data,"settings")) input.fail("Backup is missing settings.");
        var prefs = input.object(data.settings);
        var formula = input.choice(prefs,"formula","epley,brzycki,lombardi,oconner");
        var theme = input.choice(prefs,"theme","dark,light,system");
        var seconds = input.number(prefs,"restSeconds",0,3600,90);
        var catalog = new Catalog();
        var workouts = new Workouts();
        var routines = new Routines();
        var measurements = new Measurements();
        var recovery = new Recovery();
        var recoveryEntries = input.items(data,"recovery",100000);
        var ids = {};
        var counts = {"workouts":0,"measurements":0,"routines":0,"equipment":0,"exercises":0};
        transaction {
            if (structKeyExists(data,"recovery")) counts["recovery"]=0;
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var stock = catalog.inventory(userId);
            var library = catalog.exercises(userId,stock);
            var existingRoutines = routines.listRoutines(userId);
            for (var item in data.equipment) {
                if (!matchRow(stock,item,"type,label,quantity,weight,enabled")) {
                    item.id=0;
                    catalog.saveEquipment(userId,item);
                    counts.equipment++;
                }
            }
            for (var item in data.exercises) {
                var oldId = input.number(item,"id",1,9007199254740991);
                if (structKeyExists(ids,oldId)) input.fail("Duplicate backup exercise.");
                var custom = input.flag(item,"owned");
                var fields = custom ? "owned,name,muscle,tracking,measurement,unilateral,dumbbellCount,estimate,active,description,instructions,mediaUrl,notes,equipment,secondary" : "owned,name";
                var id = matchRow(library,item,fields);
                if (!id) {
                    if (!custom) input.fail("Built-in exercise could not be matched.");
                    item.id=0;
                    id=catalog.saveExercise(userId,item).id;
                    counts.exercises++;
                }
                ids[oldId]=id;
                if (input.flag(item,"hidden")) catalog.visibility(userId,{"id":id,"hidden":true});
            }
            if (structKeyExists(data,"favoriteIds")) {
                counts["favorites"]=0;
                var starred={};
                for (var id in catalog.favoriteIds(userId)) starred[id]=true;
                for (var oldFavorite in input.items(data,"favoriteIds",100000)) {
                    var favorite={"exerciseId":oldFavorite};
                    remap(favorite,ids);
                    var target=favorite.exerciseId;
                    if (!structKeyExists(starred,target)) {
                        catalog.saveFavorite(userId,{"id":target,"starred":true});
                        starred[target]=true;
                        counts.favorites++;
                    }
                }
            }
            if (structKeyExists(data,"nutrition"))
                new NutritionBackup().restore(userId,input.object(data.nutrition),counts);
            for (var item in data.routines) {
                for (var entry in input.items(item,"exercises",60)) remap(input.object(entry),ids);
                if (!matchRow(existingRoutines,item,"name,category,exercises")) {
                    item.id=0;
                    routines.save(userId,item,true);
                    counts.routines++;
                }
            }
            for (var item in data.workouts) {
                var id = input.uuid(item,"id");
                if (queryExecute("SELECT id FROM workouts WHERE user_id=? AND id=?",[userId,id]).recordCount) continue;
                item.version=0;
                for (var entry in input.items(item,"exercises",60)) remap(input.object(entry),ids);
                workouts.save(userId,item,hash(createUUID(),"SHA-256"),true);
                counts.workouts++;
            }
            for (var item in data.measurements) {
                var day=measurements.measurementDate(item);
                if (queryExecute("SELECT id FROM body_measurements WHERE user_id=? AND measured_on=?",[userId,day]).recordCount) continue;
                item.id=0;
                measurements.save(userId,item);
                counts.measurements++;
            }
            if (structKeyExists(prefs,"activityLevel")) {
                var energyPrefs={"activityLevel":prefs.activityLevel,"baselineActivity":prefs.baselineActivity ?: "easy","basalKcal":val(prefs.basalKcal ?: 0) ? prefs.basalKcal : ""};
                if (structKeyExists(prefs,"bmrSex")) energyPrefs["bmrSex"]=prefs.bmrSex;
                new Energy().save(userId,energyPrefs);
            }
            queryExecute("UPDATE user_settings SET formula=?,theme=?,rest_seconds=? WHERE user_id=?",[formula,theme,seconds,userId]);
            recovery.saveProfileBirthday(userId,prefs);
            for (var flag in input.items(data,"muscleSoreness",100000))
                recovery.flagMuscle(userId,input.object(flag));
            for (var item in recoveryEntries) {
                if (recovery.save(userId,input.object(item),"restore")) counts.recovery++;
            }
            if (structKeyExists(data,"healthReadings")) {
                counts["healthReadings"]=0;
                for (var item in input.items(data,"healthReadings",100000)) {
                    if (new HealthReadings().save(userId,input.object(item),"restore")) counts.healthReadings++;
                }
            }
            workouts.updateRecords(userId,formula);
        }
        return counts;
    }
}
