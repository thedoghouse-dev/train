component {
    variables.input = new Input();
    variables.fields = [
        {key:"weightLb",column:"weight_lb",label:"body weight",maximum:9999.99},
        {key:"waistIn",column:"waist_in",label:"waist",maximum:999.99},
        {key:"chestIn",column:"chest_in",label:"chest",maximum:999.99},
        {key:"leftArmIn",column:"arm_left_in",label:"left arm",maximum:999.99},
        {key:"rightArmIn",column:"arm_right_in",label:"right arm",maximum:999.99},
        {key:"leftThighIn",column:"thigh_left_in",label:"left thigh",maximum:999.99},
        {key:"rightThighIn",column:"thigh_right_in",label:"right thigh",maximum:999.99}
    ];

    function listEntries(required numeric userId) {
        var output = [];
        var rows = queryExecute("SELECT id,DATE_FORMAT(measured_on,'%Y-%m-%d') AS day_key,
            weight_lb,waist_in,chest_in,arm_left_in,arm_right_in,thigh_left_in,thigh_right_in
            FROM body_measurements WHERE user_id=? ORDER BY measured_on DESC,id DESC",[userId]);
        for (var row in rows) {
            var entry = {"id":val(row.id),"measuredOn":row.day_key};
            for (var field in variables.fields) {
                if (isNumeric(row[field.column] ?: "")) entry[field.key] = val(row[field.column]);
            }
            arrayAppend(output,entry);
        }
        return output;
    }

    function measurementDate(required struct data) {
        return variables.input.calendarDay(data,"measuredOn");
    }

    function save(required numeric userId, required struct data) {
        var input = variables.input;
        var id = input.number(data,"id",0,9007199254740991);
        var day = measurementDate(data);
        var result = {"measuredOn":day};
        var assignments = [];
        var columns = [];
        var params = [day];
        for (var field in variables.fields) {
            var value = input.field(data,field.key);
            if (!isSimpleValue(value)) input.fail("Invalid " & field.label & ".");
            if (len(trim(value))) {
                value = input.number(data,field.key,0.01,field.maximum,0,2);
                result[field.key] = value;
            } else {
                value = 0;
            }
            arrayAppend(params,value);
            arrayAppend(assignments,field.column & "=NULLIF(?,0)");
            arrayAppend(columns,field.column);
        }
        if (structCount(result)==1) input.fail("Enter at least one measurement.");

        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            if (id) {
                var previous = queryExecute("SELECT DATE_FORMAT(measured_on,'%Y-%m-%d') AS day_key
                    FROM body_measurements WHERE id=? AND user_id=? FOR UPDATE",[id,userId]);
                if (!previous.recordCount) input.fail("Measurement entry not found.",404);
            }
            if (!id || previous.day_key[1]!=day) {
                if (queryExecute("SELECT id FROM body_measurements WHERE user_id=? AND measured_on=?",
                    [userId,day]).recordCount) {
                    input.fail("An entry already exists for that date. Edit it in measurement history.",409);
                }
            }
            arrayAppend(params,userId);
            if (id) {
                arrayAppend(params,id);
                queryExecute("UPDATE body_measurements SET measured_on=?," & arrayToList(assignments) &
                    " WHERE user_id=? AND id=?", params);
            } else {
                queryExecute("INSERT INTO body_measurements (measured_on," & arrayToList(columns) & ",user_id)
                    VALUES (?,NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),?)",
                    params,{result:"local.created"});
                id = val(created.generatedKey);
            }
        }
        result["id"] = id;
        return result;
    }

    function remove(required numeric userId, required numeric id) {
        queryExecute("DELETE FROM body_measurements WHERE user_id=? AND id=?",[userId,id],{result:"local.removed"});
        if (!removed.recordCount) variables.input.fail("Measurement entry not found.",404);
        return {"ok":true};
    }
}
