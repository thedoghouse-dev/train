component {
    variables.input = new Input();
    variables.auth = new Auth();
    variables.catalog = new Catalog();
    variables.workouts = new Workouts();
    variables.routines = new Routines();
    variables.progress = new Progress();
    variables.measurements = new Measurements();
    variables.recovery = new Recovery();

    function respond() {
        var status = 200;
        var response = {};
        try {
            var route = variables.input.text(url,"r",30,"health");
            var method = cgi.request_method;
            var raw = "";
            var data = {};
            var expectedAccount = "";
            if (listFind("POST,PUT,DELETE",method) || (method=="GET" && listFind("state,mcp-access,favorites",route))) {
                var requestData = getHttpRequestData();
                expectedAccount = requestData.headers["X-Training-Account"] ?: "";
            }
            if (listFind("POST,PUT,DELETE",method)) {
                if ((requestData.headers["X-Training-Client"] ?: "") != "1") {
                    variables.input.fail("Missing request header.",403);
                }
                if (method!="DELETE") {
                    if (!reFindNoCase("^application/json(?:;|$)",cgi.content_type)) variables.input.fail("Send JSON.",415);
                    raw = isBinary(requestData.content) ? charsetEncode(requestData.content,"utf-8") : requestData.content;
                    if (len(raw)>(route=="restore" ? 25000000 : 750000)) variables.input.fail("Request is too large.",413);
                    if (!isJSON(raw)) variables.input.fail("Send valid JSON.");
                    data = variables.input.object(deserializeJSON(raw));
                }
            }
            response = dispatch(route,method,data,raw,expectedAccount);
        } catch (Training.Http failure) {
            status = val(failure.errorCode);
            response = {"error":failure.message};
        } catch (any failure) {
            status = 500;
            writeLog(type="error",file="application",text="Training API: " & failure.message & " at " &
                serializeJSON(failure.tagContext.map(function(frame) { return frame.template & ":" & frame.line; })));
            response = {"error":"The server could not complete this request."};
        }
        cfheader(statusCode=status);
        cfcontent(type="application/json; charset=utf-8",reset=true);
        writeOutput(serializeJSON(response));
    }

    private function dispatch(required string route, required string method, required struct data, required string raw, required string expectedAccount) {
        var action = method & ":" & route;
        switch (action) {
            case "GET:health":
                queryExecute("SELECT 1");
                return {"ok":true};
            case "POST:register": return variables.auth.register(data);
            case "POST:login": return variables.auth.login(data);
            case "POST:logout": return variables.auth.logout();
        }
        var userId = variables.auth.userId();
        if (len(expectedAccount) && compare(expectedAccount,toString(userId)) != 0) {
            variables.input.fail("Sign in to the original account to sync these workouts.",403);
        }
        switch (action) {
            case "GET:state": return state(userId);
            case "GET:rest-alerts": return new RestAlerts().config();
            case "POST:rest-alerts": return new RestAlerts().update(userId,data);
            case "GET:mcp-access": return new McpAccess().status(userId);
            case "POST:mcp-access": return new McpAccess().issue(userId);
            case "DELETE:mcp-access": return new McpAccess().revoke(userId);
            case "POST:restore":
                setting requestTimeout=120;
                return new Backup().restore(userId,data);
            case "POST:equipment": return variables.catalog.saveEquipment(userId,data);
            case "DELETE:equipment":
                return variables.catalog.removeEquipment(userId,variables.input.number(url,"id",1,9007199254740991));
            case "POST:exercises": return variables.catalog.saveExercise(userId,data);
            case "GET:favorites": return {"favoriteIds":variables.catalog.favoriteIds(userId)};
            case "PUT:favorites": return variables.catalog.saveFavorite(userId,data);
            case "POST:visibility": return variables.catalog.visibility(userId,data);
            case "POST:cancel-session": return variables.workouts.cancelSession(userId,data);
            case "POST:remove-logged": return variables.workouts.removeLogged(userId,data);
            case "PUT:workout": return variables.workouts.save(userId,data,hash(raw,"SHA-256"));
            case "POST:estimate": return variables.workouts.preview(userId,data,settings(userId).formula);
            case "PUT:settings": return saveSettings(userId,data);
            case "POST:routines": return variables.routines.save(userId,data);
            case "DELETE:routines":
                return variables.routines.remove(userId,variables.input.number(url,"id",1,9007199254740991));
            case "POST:measurements": return variables.measurements.save(userId,data);
            case "POST:recovery": return variables.recovery.save(userId,data);
            case "PUT:recovery": return variables.recovery.save(userId,data,"edit");
            case "DELETE:recovery": return variables.recovery.remove(userId,url);
            case "DELETE:measurements":
                return variables.measurements.remove(userId,variables.input.number(url,"id",1,9007199254740991));
            default: variables.input.fail("Route not found.",404);
        }
    }

    private function settings(required numeric userId) {
        var row = queryExecute("SELECT formula,theme,rest_seconds FROM user_settings WHERE user_id=?",[userId]);
        return {"formula":row.formula[1],"theme":row.theme[1],"restSeconds":val(row.rest_seconds[1])};
    }

    private function state(required numeric userId) {
        var output = {};
        transaction isolation="repeatable_read" {
            var account = queryExecute("SELECT email FROM users WHERE id=?",[userId]);
            var preferences = settings(userId);
            var equipment = variables.catalog.inventory(userId);
            var reference = variables.catalog.reference();
            var history = variables.workouts.listWorkouts(userId,preferences.formula);
            var exerciseSeries = variables.progress.series(history);
            var exercises = variables.catalog.exercises(userId,equipment);
            output = {"account":{"id":userId,"email":account.email[1]},"settings":preferences,
                "equipment":equipment,"types":reference.types,"muscles":reference.muscles,
                "exercises":exercises,"recommendations":new Recommendations().forAccount(exercises,equipment,history),
                "workouts":history,"progress":exerciseSeries,"progression":variables.progress.progression(exerciseSeries),
                "routines":variables.routines.listRoutines(userId),"favoriteIds":variables.catalog.favoriteIds(userId),
                "muscleProgress":variables.progress.muscleSummary(history),
                "measurements":variables.measurements.listEntries(userId),
                "recovery":variables.recovery.listEntries(userId),
                "records":variables.workouts.listRecords(userId)};
        }
        return output;
    }

    private function saveSettings(required numeric userId, required struct data) {
        var formula = variables.input.choice(data,"formula","epley,brzycki,lombardi,oconner");
        var theme = variables.input.choice(data,"theme","system,light,dark");
        transaction {
            queryExecute("SELECT id FROM users WHERE id=? FOR UPDATE",[userId]);
            var current = settings(userId);
            var restSeconds = variables.input.number(data,"restSeconds",0,3600,current.restSeconds);
            queryExecute("UPDATE user_settings SET formula=?,theme=?,rest_seconds=? WHERE user_id=?",[formula,theme,restSeconds,userId]);
            if (current.formula != formula) variables.workouts.updateRecords(userId,formula);
        }
        return {"ok":true};
    }
}
