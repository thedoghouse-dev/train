component {
    variables.directory = "/var/lib/train-private/openrouter";
    variables.input = new Input();

    private function keyPath(required numeric userId) {
        return variables.directory & "/" & userId & ".key";
    }

    function status(required numeric userId) {
        var personal = fileExists(keyPath(userId));
        return {"personal":personal,"available":personal || len(trim(server.system.environment["OPENROUTER_API_KEY"] ?: ""))>0};
    }

    function forScan(required numeric userId) {
        lock name="train-openrouter-#userId#" type="readonly" timeout=5 {
            if (fileExists(keyPath(userId))) return trim(fileRead(keyPath(userId),"utf-8"));
        }
        return trim(server.system.environment["OPENROUTER_API_KEY"] ?: "");
    }

    function save(required numeric userId, required struct data) {
        var token = variables.input.requiredText(data,"key",512);
        if (!reFind("^sk-or-[A-Za-z0-9_-]{16,}$",token)) variables.input.fail("Enter a complete OpenRouter API key starting with sk-or-.");
        lock name="train-openrouter-#userId#" type="exclusive" timeout=5 {
            directoryCreate(variables.directory,true,true);
            fileSetAccessMode(variables.directory,"700");
            var files = createObject("java","java.nio.file.Files");
            var directory = createObject("java","java.io.File").init(variables.directory);
            var temp = files.createTempFile(directory.toPath(),"key-", ".tmp",[]);
            try {
                fileSetAccessMode(temp.toString(),"600");
                fileWrite(temp.toString(),token,"utf-8");
                if (!temp.toFile().renameTo(createObject("java","java.io.File").init(keyPath(userId))))
                    variables.input.fail("Could not save the OpenRouter key.",503);
            } finally {
                files.deleteIfExists(temp);
            }
        }
        return status(userId);
    }

    function remove(required numeric userId) {
        lock name="train-openrouter-#userId#" type="exclusive" timeout=5 {
            if (fileExists(keyPath(userId))) fileDelete(keyPath(userId));
        }
        return status(userId);
    }
}
