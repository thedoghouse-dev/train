component {
    function fail(required string message, numeric status=400) {
        throw(type="Training.Http", message=message, errorCode=status);
    }

    function object(required any value) {
        if (!isStruct(value)) fail("Expected a JSON object.");
        return value;
    }

    function field(required struct data, required string key, any fallback="") {
        if (!structKeyExists(data, key) || isNull(data[key])) return fallback;
        return data[key];
    }

    function text(required struct data, required string key, required numeric maxLength, string fallback="") {
        var value = field(data, key, fallback);
        if (!isSimpleValue(value) || len(value) > maxLength) fail("Invalid " & key & ".");
        return trim(value);
    }

    function requiredText(required struct data, required string key, required numeric maxLength) {
        var value = text(data, key, maxLength);
        if (!len(value)) fail(key & " is required.");
        return value;
    }

    function mealTime(required struct data) {
        var value = text(data,"eatenAt",5);
        if (len(value) && !reFind("^([01][0-9]|2[0-3]):[0-5][0-9]$",value)) fail("Enter a valid meal time.");
        return value;
    }

    function calendarDay(required struct data, required string key) {
        var day = requiredText(data,key,10);
        if (!reFind("^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$",day)) fail("Enter a valid calendar date.");
        try {
            createObject("java","java.time.LocalDate").parse(day);
        } catch (java.time.format.DateTimeParseException invalidDate) {
            fail("Enter a valid calendar date.");
        }
        return day;
    }

    function choice(required struct data, required string key, required string options, string fallback="") {
        var value = text(data, key, 40, fallback);
        if (!listFind(options, value)) fail("Invalid " & key & ".");
        return value;
    }

    function number(required struct data, required string key, required numeric minimum,
        required numeric maximum, numeric fallback=0, numeric decimals=0) {
        var value = field(data, key, fallback);
        if (!isNumeric(value) || value < minimum || value > maximum ||
            abs(value * (10 ^ decimals) - round(value * (10 ^ decimals))) > 0.000001) fail("Invalid " & key & ".");
        return value + 0;
    }

    function flag(required struct data, required string key, boolean fallback=false) {
        var value = field(data, key, fallback);
        if (!isBoolean(value)) fail("Invalid " & key & ".");
        return value ? true : false;
    }

    function items(required struct data, required string key, required numeric maximum) {
        var value = field(data, key, []);
        if (!isArray(value) || arrayLen(value) > maximum) fail("Invalid " & key & ".");
        return value;
    }

    function uuid(required struct data, required string key) {
        var value = lcase(text(data, key, 36));
        if (!reFind("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$", value)) fail("Invalid " & key & ".");
        return value;
    }

    function credentials(required struct data, boolean registration=false) {
        var email = lcase(requiredText(data, "email", 254));
        var password = field(data, "password");
        if (!isValid("email", email) || !isSimpleValue(password) || len(password) > 256 ||
            len(password) < (registration ? 12 : 1)) {
            fail(registration ? "Enter an email and a password of at least 12 characters." : "Incorrect email or password.", registration ? 400 : 401);
        }
        return {"email": email, "password": password};
    }
}
