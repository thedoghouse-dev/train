component {
    variables.input = new Input();
    variables.names = listToArray("Sodium,Potassium,Calcium,Iron,Vitamin D,Vitamin A,Vitamin C,Vitamin E,Vitamin K,Thiamin,Riboflavin,Niacin,Vitamin B6,Folate,Vitamin B12,Biotin,Pantothenic acid,Choline,Phosphorus,Iodine,Magnesium,Zinc,Selenium,Copper,Manganese,Chromium,Molybdenum,Chloride,Fluoride");
    variables.units = ["mg","mcg","g","% DV","IU","mcg RAE","mcg DFE","mg NE"];

    function catalog() { return {"names":variables.names,"units":variables.units}; }

    function readValues(required struct data, boolean snapshot=false) {
        var rows = variables.input.items(data,"micronutrients",snapshot ? 232 : 100);
        var values = [];
        var seen = {};
        for (var row in rows) {
            variables.input.object(row);
            var n = arrayFindNoCase(variables.names,variables.input.requiredText(row,"name",40));
            var u = arrayFindNoCase(variables.units,variables.input.requiredText(row,"unit",12));
            if (!n || !u) variables.input.fail("Choose a supported vitamin, mineral and unit.");
            var key = n & "/" & u;
            if (structKeyExists(seen,key)) variables.input.fail("Remove the duplicate nutrient and unit.");
            seen[key] = true;
            var amount=variables.input.field(row,"amount",-1);
            if (!snapshot) amount=variables.input.number(row,"amount",0,10000000,-1,6);
            else if (!isNumeric(amount) || amount<0 || amount>1e30) variables.input.fail("Invalid nutrient amount.");
            arrayAppend(values,{"name":variables.names[n],"unit":variables.units[u],"amount":amount+0});
        }
        return values;
    }

    function stored(required struct row) {
        var encoded = row.micronutrients ?: "";
        return len(encoded) ? deserializeJSON(encoded) : [];
    }

    // Sum known contributions. Activity units and printed daily values have distinct bases.
    function add(required array total, required array values, numeric factor=1) {
        for (var v in values) {
            var unit = v.unit;
            var amount = v.amount * factor;
            if (listFind("mg,mcg,g",unit)) {
                var preferMcg = listFindNoCase("Vitamin D,Vitamin A,Vitamin K,Folate,Vitamin B12,Biotin,Iodine,Selenium,Chromium,Molybdenum",v.name);
                amount *= unit=="g" ? 1000 : unit=="mcg" ? 0.001 : 1;
                if (preferMcg) amount *= 1000;
                unit = preferMcg ? "mcg" : "mg";
            }
            var found = false;
            for (var current in total) {
                if (current.name==v.name && current.unit==unit) {
                    current.amount += amount;
                    found = true;
                    break;
                }
            }
            if (!found) arrayAppend(total,{"name":v.name,"unit":unit,"amount":amount});
        }
        return total;
    }
}
