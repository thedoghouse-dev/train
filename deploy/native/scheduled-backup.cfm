<cfscript>
setting showDebugOutput=false requestTimeout=150;
try {
    if (cgi.request_method!="POST" || !listFind("127.0.0.1,::1",cgi.remote_addr)
        || !new strength.DailyBackup().run(getHttpRequestData(false).headers["X-Train-Job"] ?: "")) {
        cfheader(statusCode=404);
    } else {
        cfheader(statusCode=204);
    }
} catch (any problem) {
    cfheader(statusCode=500);
    writeLog(type="error",file="application",text="Train scheduled backup failed (" & problem.type & ") at " &
        serializeJSON(problem.tagContext.map(function(frame) { return frame.template & ":" & frame.line; })));
}
</cfscript>
