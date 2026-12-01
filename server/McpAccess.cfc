component {
    function status(required numeric userId) {
        return {"enabled":queryExecute("SELECT user_id FROM mcp_access WHERE user_id=?",[userId]).recordCount>0};
    }

    function issue(required numeric userId) {
        var token = "ll_read_" & lcase(binaryEncode(binaryDecode(generateSecretKey("AES",256),"base64"),"hex"));
        queryExecute("INSERT INTO mcp_access (user_id,token_hash) VALUES (?,?)
            ON DUPLICATE KEY UPDATE token_hash=VALUES(token_hash)",[userId,hash(token,"SHA-256")]);
        return {"token":token};
    }

    function revoke(required numeric userId) {
        queryExecute("DELETE FROM mcp_access WHERE user_id=?",[userId]);
        return {"ok":true};
    }

    function owner(required string authorization) {
        if (!reFind("^Bearer ll_read_[a-f0-9]{64}$",authorization)) return 0;
        var row=queryExecute("SELECT user_id FROM mcp_access WHERE token_hash=?",
            [hash(listLast(authorization," "),"SHA-256")]);
        return row.recordCount ? row.user_id[1] : 0;
    }
}
