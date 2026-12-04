/* Standalone import uses the same range logic as the panel. */
/*CORE*/
(function () {
    var keys = /*KEYS*/[];
    var region = /*REGION*/null;
    var color = /*COLOR*/false;
    var fps = /*FPS*/0;
    var scope = prompt("Scope: work = intersect with work area, source = entire analyzed range", "work");
    if (scope === null) return;
    var defaults = color ? "1,2,3,4,5,7,8,9,10,11,12" : "1,2,3,4,5";
    if (keys[0][6] !== 0) defaults += ",6";
    var selection = prompt("Update only these controls (1 rotation, 2 height, 3 scale, 4/5 perspective, 6 convergence, 7-9 RGB gain, 10-12 RGB offset)", defaults);
    if (selection === null) return;
    var mode = prompt("keep = protect existing keys, replace = replace keys inside selection", "keep");
    if (mode === null) return;
    if (mode !== "keep" && mode !== "replace") throw new Error("Unknown mode.");
    ApplyAlignment({keys:keys, region:region, color:color, fps:fps}, scope, 0, 0, selection, mode);
}());
