component {
    variables.input = new Input();
    variables.training = new Training();

    function reference() {
        return {
            "types": queryExecute("SELECT id AS type,name FROM equipment ORDER BY name", [], {returnType:"array"}),
            "muscles": queryExecute("SELECT id,name FROM muscle_groups ORDER BY name", [], {returnType:"array"})
        };
    }

    function inventory(required numeric userId) {
        var rows = queryExecute("SELECT id,equipment_id,label,quantity,IFNULL(weight_lb,0) AS weight,enabled
            FROM user_equipment WHERE user_id=? ORDER BY label,id", [userId], {returnType:"array"});
        return rows.map(function(row) {
            return {"id":row.id,"type":row.equipment_id,"label":row.label,"quantity":row.quantity,
                "weight":row.weight,"enabled":row.enabled == 1};
        });
    }

    function exercises(required numeric userId, required array inventory) {
        var rows = queryExecute("SELECT e.*,IF(v.exercise_id IS NULL,0,1) AS hidden
            FROM exercises e LEFT JOIN exercise_visibility v ON v.exercise_id=e.id AND v.user_id=?
            WHERE e.user_id IS NULL OR e.user_id=? ORDER BY e.name", [userId,userId]);
        var equipment = queryExecute("SELECT r.* FROM exercise_equipment r JOIN exercises e ON e.id=r.exercise_id
            WHERE e.user_id IS NULL OR e.user_id=?", [userId]);
        var muscles = queryExecute("SELECT r.* FROM exercise_muscle_groups r JOIN exercises e ON e.id=r.exercise_id
            WHERE e.user_id IS NULL OR e.user_id=?", [userId]);
        var requirements = {};
        var secondary = {};
        var counts = {};
        for (var item in inventory) {
            if (item.enabled) counts[item.type] = (counts[item.type] ?: 0) + item.quantity;
        }
        for (var item in equipment) {
            if (!structKeyExists(requirements,item.exercise_id)) requirements[item.exercise_id] = [];
            arrayAppend(requirements[item.exercise_id], {"type":item.equipment_id,"quantity":item.quantity});
        }
        for (var item in muscles) {
            if (!structKeyExists(secondary,item.exercise_id)) secondary[item.exercise_id] = [];
            arrayAppend(secondary[item.exercise_id], item.muscle_id);
        }
        var output = [];
        for (var row in rows) {
            var item = snapshot(row);
            item["id"] = row.id;
            item["description"] = row.description;
            item["instructions"] = row.instructions;
            item["mediaUrl"] = row.media_url;
            item["notes"] = row.notes;
            item["owned"] = !isNull(row.user_id) && val(row.user_id) > 0;
            item["active"] = row.active == 1;
            item["hidden"] = row.hidden == 1;
            item["equipment"] = requirements[row.id] ?: [];
            item["secondary"] = secondary[row.id] ?: [];
            item["available"] = item.active && !item.hidden && variables.training.available(item.equipment, counts);
            item["suggestedWeight"] = 0;
            if (item.measurement == "per_dumbbell") {
                var quantities = {};
                for (var stock in inventory) {
                    if (stock.enabled && stock.type == "dumbbell" && stock.weight > 0) {
                        quantities[stock.weight] = (quantities[stock.weight] ?: 0) + stock.quantity;
                    }
                }
                var requiredCount = item.dumbbellCount;
                for (var requirement in item.equipment) {
                    if (requirement.type == "dumbbell") requiredCount = max(requiredCount,requirement.quantity);
                }
                for (var weight in quantities) {
                    if (quantities[weight] >= requiredCount && (!item.suggestedWeight || weight < item.suggestedWeight)) {
                        item["suggestedWeight"] = weight + 0;
                    }
                }
            }
            arrayAppend(output, item);
        }
        return output;
    }

    function snapshot(required struct row) {
        return {"name":row.name,"muscle":row.muscle_id,"tracking":row.tracking,
            "unilateral":row.unilateral == 1,"measurement":row.measurement,
            "dumbbellCount":row.dumbbell_count,"estimate":row.estimate == 1};
    }

    function findExercise(required numeric userId, required numeric exerciseId) {
        var rows = queryExecute("SELECT * FROM exercises WHERE id=? AND (user_id IS NULL OR user_id=?)",
            [exerciseId,userId], {returnType:"array"});
        if (!arrayLen(rows)) variables.input.fail("Exercise not found.",404);
        return rows[1];
    }

    function saveEquipment(required numeric userId, required struct data) {
        var id = variables.input.number(data,"id",0,9007199254740991);
        var type = variables.input.requiredText(data,"type",32);
        if (!queryExecute("SELECT id FROM equipment WHERE id=?",[type]).recordCount) variables.input.fail("Unknown equipment type.");
        var params = [type,variables.input.requiredText(data,"label",80),variables.input.number(data,"quantity",1,1000,1),
            variables.input.number(data,"weight",0,100000,0,2),variables.input.flag(data,"enabled",true) ? 1 : 0];
        if (id) {
            if (!queryExecute("SELECT id FROM user_equipment WHERE id=? AND user_id=?",[id,userId]).recordCount) {
                variables.input.fail("Equipment not found.",404);
            }
            arrayAppend(params,id);
            arrayAppend(params,userId);
            queryExecute("UPDATE user_equipment SET equipment_id=?,label=?,quantity=?,weight_lb=NULLIF(?,0),enabled=?
                WHERE id=? AND user_id=?",params);
        } else {
            arrayAppend(params,userId);
            queryExecute("INSERT INTO user_equipment (equipment_id,label,quantity,weight_lb,enabled,user_id)
                VALUES (?,?,?,NULLIF(?,0),?,?)",params);
        }
        return {"ok":true};
    }

    function removeEquipment(required numeric userId, required numeric id) {
        queryExecute("DELETE FROM user_equipment WHERE id=? AND user_id=?",[id,userId]);
        return {"ok":true};
    }

    function favoriteIds(required numeric userId) {
        var ids = [];
        for (var row in queryExecute("SELECT exercise_id FROM exercise_favorites WHERE user_id=? AND starred=1 ORDER BY exercise_id",[userId])) {
            arrayAppend(ids,val(row.exercise_id));
        }
        return ids;
    }

    function saveFavorite(required numeric userId, required struct data) {
        var id = variables.input.number(data,"id",1,9007199254740991);
        findExercise(userId,id);
        if (!structKeyExists(data,"starred")) variables.input.fail("starred is required.");
        var starred = variables.input.flag(data,"starred");
        var legacy = variables.input.flag(data,"legacy");
        var sql = "INSERT INTO exercise_favorites (user_id,exercise_id,starred) VALUES (?,?,?)";
        // An older device importing its stars must respect a later explicit unstar.
        queryExecute(sql & (legacy ? " ON DUPLICATE KEY UPDATE exercise_id=VALUES(exercise_id)" :
            " ON DUPLICATE KEY UPDATE starred=VALUES(starred)"),[userId,id,starred ? 1 : 0]);
        return {"ok":true};
    }

    function visibility(required numeric userId, required struct data) {
        var id = variables.input.number(data,"id",1,9007199254740991);
        findExercise(userId,id);
        if (variables.input.flag(data,"hidden")) {
            queryExecute("INSERT IGNORE INTO exercise_visibility VALUES (?,?)",[userId,id]);
        } else {
            queryExecute("DELETE FROM exercise_visibility WHERE user_id=? AND exercise_id=?",[userId,id]);
        }
        return {"ok":true};
    }

    function saveExercise(required numeric userId, required struct data) {
        var id = variables.input.number(data,"id",0,9007199254740991);
        var name = variables.input.requiredText(data,"name",100);
        var muscle = variables.input.requiredText(data,"muscle",24);
        var measurement = variables.input.choice(data,"measurement","bodyweight,total,per_dumbbell");
        var tracking = variables.input.choice(data,"tracking","reps,time,distance");
        var count = measurement == "per_dumbbell" ? variables.input.number(data,"dumbbellCount",1,2,1) : 0;
        var mediaUrl = variables.input.text(data,"mediaUrl",500);
        if (len(mediaUrl) && (!isValid("url",mediaUrl) || !reFindNoCase("^https://",mediaUrl))) {
            variables.input.fail("Enter a valid HTTPS link for instructional media.");
        }
        if (!queryExecute("SELECT id FROM muscle_groups WHERE id=?",[muscle]).recordCount) variables.input.fail("Unknown muscle group.");
        var canEstimate = variables.input.flag(data,"estimate") && tracking=="reps" && measurement!="bodyweight";
        var params = [name,variables.input.text(data,"description",2000),muscle,
            variables.input.text(data,"instructions",4000),tracking,variables.input.flag(data,"unilateral") ? 1 : 0,
            measurement,count,canEstimate ? 1 : 0,
            variables.input.flag(data,"active",true) ? 1 : 0,mediaUrl,variables.input.text(data,"notes",4000)];
        var requirements = {};
        for (var value in variables.input.items(data,"equipment",20)) {
            var item = variables.input.object(value);
            var type = variables.input.requiredText(item,"type",32);
            if (!queryExecute("SELECT id FROM equipment WHERE id=?",[type]).recordCount) variables.input.fail("Unknown equipment type.");
            requirements[type] = variables.input.number(item,"quantity",1,1000,1);
        }
        if (count) requirements["dumbbell"] = max(requirements["dumbbell"] ?: 0,count);
        var secondary = {};
        for (var value in variables.input.items(data,"secondary",20)) {
            if (!isSimpleValue(value) || !queryExecute("SELECT id FROM muscle_groups WHERE id=?",[value]).recordCount) {
                variables.input.fail("Unknown secondary muscle.");
            }
            if (value != muscle) secondary[value] = true;
        }
        transaction {
            if (id) {
                if (!queryExecute("SELECT id FROM exercises WHERE id=? AND user_id=? FOR UPDATE",[id,userId]).recordCount) {
                    variables.input.fail("Custom exercise not found.",404);
                }
                arrayAppend(params,id);
                arrayAppend(params,userId);
                queryExecute("UPDATE exercises SET name=?,description=?,muscle_id=?,instructions=?,tracking=?,
                    unilateral=?,measurement=?,dumbbell_count=?,estimate=?,active=?,media_url=?,notes=? WHERE id=? AND user_id=?",params);
            } else {
                arrayAppend(params,userId);
                queryExecute("INSERT INTO exercises (name,description,muscle_id,instructions,tracking,unilateral,
                    measurement,dumbbell_count,estimate,active,media_url,notes,user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    params,{result:"local.created"});
                id = val(created.generatedKey);
            }
            queryExecute("DELETE FROM exercise_equipment WHERE exercise_id=?",[id]);
            for (var type in requirements) {
                queryExecute("INSERT INTO exercise_equipment VALUES (?,?,?)",[id,type,requirements[type]]);
            }
            queryExecute("DELETE FROM exercise_muscle_groups WHERE exercise_id=?",[id]);
            for (var group in secondary) queryExecute("INSERT INTO exercise_muscle_groups VALUES (?,?)",[id,group]);
        }
        return {"id":id};
    }
}
