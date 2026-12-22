(() => {
  const shots = ["push", "counter", "drift", "pull"];
  const tertiary = ["police-badge", "handcuffs", "bodycam", "case-file", "flashlight-keys", "police-radio", "evidence-markers", "evidence-packages", "megaphone", "police-badge", "emergency-lightbar", "bodycam"];
  const scenes = [...document.querySelectorAll(".scene")];

  scenes.forEach((scene, index) => {
    if (!scene.dataset.shot) scene.dataset.shot = shots[index % shots.length];
    const props = (scene.dataset.props || "").split(",").map((value) => value.trim()).filter(Boolean);
    if (props.length < 3) props.push(tertiary[index % tertiary.length]);
    scene.dataset.props = props.slice(0, 3).join(",");
  });

  const propLayer = document.querySelector(".scene-props");
  if (propLayer && !propLayer.querySelector(".prop-c")) {
    const prop = document.createElement("img");
    prop.className = "scene-prop prop-c";
    prop.alt = "";
    prop.decoding = "async";
    propLayer.append(prop);
  }
})();
