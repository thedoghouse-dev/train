// Mounted only in the isolated photo-lookup integration suite.
component extends="OriginalMealPhoto" {
    function readStructured(required numeric userId,required struct payload,string task="photo") {
        if (payload.response_format.json_schema.name!="spoken_photo_meal") return super.readStructured(argumentCollection=arguments);
        var content=payload.messages[2].content;
        if (arrayLen(content)!=5 || content[3].type!="image_url" || content[5].type!="image_url" ||
            !find("Package cover",content[2].text) || !find("Nutrition label",content[4].text) ||
            !find("rice",content[1].text)) throw(message="Expected transcript and both labeled photos.");
        if (!find("150 g",content[1].text)) return {"labels":[],"remaining":"","question":"How much rice did you eat?"};
        return {"labels":[{"name":"Rice","printedServing":"100 g","labelQuantity":100,"eatenQuantity":150,"unit":"g","photoNumber":2,
            "calories":120,"protein":3,"carbs":26,"fat":0.5,"micronutrients":[{"name":"Sodium","unit":"mg","amount":200}]}],
            "remaining":"a bacon gouda sandwich at Starbucks","question":""};
    }
}
