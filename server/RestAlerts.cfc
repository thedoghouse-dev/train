component {
    variables.input = new Input();
    variables.root = "/var/lib/lift-log-rest/";

    function config() {
        if (!fileExists(variables.root & "public.key")) variables.input.fail("Phone alerts are unavailable on this server.",503);
        return {"publicKey":trim(fileRead(variables.root & "public.key"))};
    }

    function update(required numeric userId, required struct data) {
        config();
        var device = variables.input.uuid(data,"device");
        var revision = variables.input.number(data,"revision",1,9007199254740991);
        var seconds = variables.input.number(data,"seconds",0,3600);
        var endpoint = seconds ? variables.input.requiredText(data,"endpoint",4096) : "";
        if (seconds && !reFind("^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^\s]+$",endpoint)) {
            variables.input.fail("This browser's notification service is unsupported.");
        }
        var path = variables.root & "jobs/" & userId & "-" & device & ".json";
        lock name="lift-log-alert-#userId#-#device#" type="exclusive" timeout=5 {
            if (!fileExists(path) || deserializeJSON(fileRead(path)).revision < revision) {
                var due = seconds ? createObject("java","java.lang.System").currentTimeMillis()/1000 + seconds : 0;
                var tmp = path & ".tmp";
                fileWrite(tmp,serializeJSON({"due":due,"endpoint":endpoint,"revision":revision}));
                fileSetAccessMode(tmp,"644");
                if (!createObject("java","java.io.File").init(tmp).renameTo(createObject("java","java.io.File").init(path))) variables.input.fail("Could not schedule the alert.",503);
            }
        }
        return {"ok":true};
    }
}
