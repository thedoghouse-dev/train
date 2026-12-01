component {
    variables.input = new Input();
    variables.cookieName = "training_session";
    variables.random = createObject("java", "java.security.SecureRandom").init();

    private function randomToken() {
        return lcase(replace(createObject("java","java.util.UUID").randomUUID().toString(), "-", "", "all")
            & replace(createObject("java","java.util.UUID").randomUUID().toString(), "-", "", "all"));
    }

    private function nowMs() {
        return createObject("java", "java.lang.System").currentTimeMillis();
    }

    private function passwordHash(required string password, required string salt) {
        var spec = createObject("java", "javax.crypto.spec.PBEKeySpec").init(
            createObject("java", "java.lang.String").init(password).toCharArray(),
            binaryDecode(salt, "hex"), javaCast("int", 600000), javaCast("int", 256)
        );
        try {
            return binaryEncode(createObject("java", "javax.crypto.SecretKeyFactory")
                .getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(), "hex");
        } finally {
            spec.clearPassword();
        }
    }

    function rateLimit() {
        var key = hash(cgi.remote_addr, "SHA-256");
        var now = nowMs();
        queryExecute("DELETE FROM login_limits WHERE window_end <= ?", [now]);
        queryExecute("INSERT INTO login_limits VALUES (?,1,?) ON DUPLICATE KEY UPDATE attempts=attempts+1",
            [key, now + 15 * 60 * 1000]);
        if (queryExecute("SELECT attempts FROM login_limits WHERE client_key=?", [key]).attempts[1] > 30) {
            variables.input.fail("Too many attempts. Try again in 15 minutes.", 429);
        }
    }

    function register(required struct data) {
        var privateSetup = request.privateRegistration ?: false;
        var invite = variables.input.text(data,"setupToken",64);
        if (privateSetup && !reFind("^[a-f0-9]{64}$",invite)) variables.input.fail("A private setup link is required.",403);
        if (!privateSetup && (server.system.environment["ALLOW_REGISTRATION"] ?: "true") != "true") variables.input.fail("Registration is closed.", 403);
        rateLimit();
        var credentials = variables.input.credentials(data, true);
        var salt = binaryEncode(variables.random.generateSeed(javaCast("int", 16)), "hex");
        var encoded = salt & "$" & passwordHash(credentials.password, salt);
        var userId = 0;
        transaction {
            if (privateSetup) {
                queryExecute("DELETE FROM setup_invites WHERE token_hash=? AND expires_at>?",
                    [hash(invite,"SHA-256"),nowMs()],{result:"local.consumed"});
                if (!consumed.recordCount) variables.input.fail("This setup link has expired or was already used.",403);
            }
            queryExecute("INSERT IGNORE INTO users (email,password_hash) VALUES (?,?)",
                [credentials.email, encoded], {result:"local.created"});
            if (!created.recordCount) variables.input.fail("An account already exists for that email.", 409);
            userId = created.generatedKey;
            queryExecute("INSERT INTO user_settings (user_id,theme) VALUES (?,'dark')", [userId]);
            queryExecute("INSERT INTO user_equipment (user_id,equipment_id,label,quantity,weight_lb)
                VALUES (?,'dumbbell','25 lb dumbbells',2,25),(?,'bench','Flat bench',1,NULL)", [userId,userId]);
        }
        return startSession(userId);
    }

    function login(required struct data) {
        rateLimit();
        var credentials = variables.input.credentials(data);
        var users = queryExecute("SELECT id,password_hash FROM users WHERE email=?", [credentials.email]);
        var salt = users.recordCount ? listFirst(users.password_hash[1], "$") : repeatString("00",16);
        var derived = passwordHash(credentials.password, salt);
        var expectedHash = users.recordCount ? listLast(users.password_hash[1], "$") : repeatString("00",32);
        var valid = createObject("java", "java.security.MessageDigest").isEqual(binaryDecode(derived,"hex"), binaryDecode(expectedHash,"hex"));
        if (!valid || !users.recordCount) variables.input.fail("Incorrect email or password.", 401);
        return startSession(users.id[1]);
    }

    private function writeCookie(required string value, required numeric seconds) {
        var attributes = "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" & seconds;
        if ((request.secureSessionCookie ?: false) || (server.system.environment["COOKIE_SECURE"] ?: "false") == "true" || cgi.https == "on") attributes &= "; Secure";
        cfheader(name="Set-Cookie", value=variables.cookieName & "=" & value & attributes);
    }

    private function startSession(required numeric userId) {
        revoke();
        var token = randomToken();
        var seconds = 30 * 24 * 60 * 60;
        queryExecute("DELETE FROM sessions WHERE user_id=? AND expires_at<=?", [userId,nowMs()]);
        queryExecute("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",
            [hash(token,"SHA-256"),userId,nowMs() + seconds * 1000]);
        writeCookie(token, seconds);
        return {"ok":true};
    }

    private function sessionToken() {
        var token = cookie[variables.cookieName] ?: "";
        return reFind("^[a-f0-9]{64}$",token) ? token : "";
    }

    function userId() {
        var token = sessionToken();
        if (!len(token)) variables.input.fail("Sign in to continue.", 401);
        var row = queryExecute("SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?",
            [hash(token,"SHA-256"),nowMs()]);
        if (!row.recordCount) variables.input.fail("Sign in to continue.", 401);
        return row.user_id[1];
    }

    private function revoke() {
        var token = sessionToken();
        if (len(token)) queryExecute("DELETE FROM sessions WHERE token_hash=?", [hash(token,"SHA-256")]);
    }

    function logout() {
        revoke();
        writeCookie("", 0);
        return {"ok":true};
    }
}
