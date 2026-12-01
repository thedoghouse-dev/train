component {
    this.name = "PersonalStrengthTraining";
    this.sessionManagement = false;
    this.setClientCookies = false;
    this.mappings["/strength"] = "/opt/strength";
    this.datasources["training"] = {
        class: "com.mysql.cj.jdbc.Driver",
        bundleName: "com.mysql.cj",
        connectionString: "jdbc:mysql://" & (server.system.environment["DB_HOST"] ?: "db") & ":3306/training",
        username: "training",
        password: server.system.environment["DB_PASSWORD"] ?: ""
    };
    this.datasource = "training";

    function onRequestStart() {
        setting showDebugOutput=false requestTimeout=30;
        cfheader(name="Cache-Control", value="no-store");
        cfheader(name="X-Content-Type-Options", value="nosniff");
        return true;
    }
}
