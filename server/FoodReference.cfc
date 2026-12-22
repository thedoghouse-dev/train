component {
    function beverages() {
        if (!structKeyExists(application,"usdaBeverages2018")) {
            lock name="train-usda-beverages-2018" type="exclusive" timeout=10 {
                if (!structKeyExists(application,"usdaBeverages2018"))
                    application.usdaBeverages2018 = deserializeJSON(fileRead(getDirectoryFromPath(getCurrentTemplatePath()) & "usda-beverages-2018.json","utf-8"));
            }
        }
        return application.usdaBeverages2018;
    }

    function catalog() {
        if (!structKeyExists(application,"usdaSr2018")) {
            lock name="train-usda-sr-2018" type="exclusive" timeout=10 {
                if (!structKeyExists(application,"usdaSr2018")) application.usdaSr2018 = deserializeJSON(fileRead(getDirectoryFromPath(getCurrentTemplatePath()) & "usda-sr.json","utf-8"));
            }
        }
        return application.usdaSr2018;
    }
}
