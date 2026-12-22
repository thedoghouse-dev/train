component {
    // Only the local systemd job chooses the account. No HTTP parameter selects a user or path.
    private function owner() {
        var binding="/var/lib/train-backup/owner";
        if (fileExists(binding)) {
            var account=queryExecute("SELECT id FROM users WHERE SHA2(CONCAT(id,':',email,':',created_at),256)=?",
                [trim(fileRead(binding))]);
            if (account.recordCount!=1) throw(message="Backup account binding no longer matches.");
            return account.id[1];
        }
        // First run only. Require a unique match to workouts in the owner's prior export.
        var proof=listToArray(trim(fileRead("/var/lib/train-backup/bootstrap")),",");
        if (!arrayLen(proof) || arrayLen(proof)>5) throw(message="Invalid backup setup.");
        var matches=queryExecute("SELECT user_id FROM workouts WHERE SHA2(LOWER(id),256) IN (:proof)
            GROUP BY user_id HAVING COUNT(DISTINCT id)=:total",{
            proof:{value:arrayToList(proof),list:true,sqltype:"varchar"},total:arrayLen(proof)});
        if (matches.recordCount!=1) throw(message="Could not identify one backup account.");
        var ownerRow=queryExecute("SELECT SHA2(CONCAT(id,':',email,':',created_at),256) AS fingerprint FROM users WHERE id=?",
            [matches.user_id[1]]);
        fileWrite("/run/train-backup/owner",ownerRow.fingerprint[1],"UTF-8");
        return matches.user_id[1];
    }

    function run(required string ticket) {
        if (!reFind("^[a-f0-9]{64}$",ticket)) return false;
        lock name="train-daily-backup" type="exclusive" timeout=5 {
            var path="/run/train-backup/ticket";
            if (!fileExists(path) || compare(fileRead(path),ticket)!=0) return false;
            fileDelete(path);
        }
        var userId=owner();
        var snapshot=new strength.Api().state(userId,true);
        var doc={"format":"lift-log-backup","version":1,
            "exportedAt":createObject("java","java.time.Instant").now().toString()};
        for (var key in ["settings","equipment","routines","measurements","exercises","workouts","favoriteIds",
            "nutrition","healthReadings","muscleSoreness","recovery"]) doc[key]=snapshot[key];
        fileWrite("/run/train-backup/snapshot.json",serializeJSON(doc),"UTF-8");
        return true;
    }
}
