component {
    this.name = "LiftLogTrainProduction";
    this.sessionManagement = false;
    this.setClientCookies = false;
    this.mappings["/strength"] = getDirectoryFromPath(getCurrentTemplatePath()) & "../../../server";
    this.datasource = "train";

    function onRequestStart() {
        request.privateRegistration = true;
        request.secureSessionCookie = true;
        setting showDebugOutput=false requestTimeout=30;
        cfheader(name="Cache-Control", value="no-store");
        cfheader(name="X-Content-Type-Options", value="nosniff");
        return true;
    }
}
