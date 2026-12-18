/* global THREE */
// Builds the player's starfighter and animates its engines. Geometry is created once per page load.

export function createShip(assets) {
  const group = new THREE.Group();
  const wingtipLights = [];
  const thrusters = [];
  const engineGlows = [];

  const hullPrimary = new THREE.MeshStandardMaterial({ color: 0xe6f1ff, metalness: 0.72, roughness: 0.24 });
  const hullDark = new THREE.MeshStandardMaterial({ color: 0x1d2c44, metalness: 0.82, roughness: 0.32 });
  const hullAccent = new THREE.MeshStandardMaterial({
    color: 0x1e66ff, metalness: 0.55, roughness: 0.28, emissive: 0x0a2566, emissiveIntensity: 0.45
  });
  const canopyMat = new THREE.MeshPhongMaterial({
    color: 0x00e5ff, emissive: 0x007ea7, emissiveIntensity: 0.75, shininess: 140,
    specular: 0xffffff, transparent: true, opacity: 0.9
  });
  const neonMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff });

  const add = (geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // Nose, fuselage, belly, spine, tail fins, canopy
  const noseGeo = new THREE.ConeGeometry(0.68, 3.2, 6).rotateX(-Math.PI / 2).scale(1.15, 0.58, 1);
  add(noseGeo, hullPrimary, 0, 0, -2.6);
  const bodyGeo = new THREE.CylinderGeometry(0.66, 0.92, 2.9, 6).rotateX(Math.PI / 2).scale(1.18, 0.58, 1);
  add(bodyGeo, hullPrimary, 0, 0, 0.25);
  add(new THREE.BoxGeometry(1.15, 0.35, 3.2), hullDark, 0, -0.26, 0.15);
  add(new THREE.BoxGeometry(0.28, 0.36, 2.3), hullAccent, 0, 0.38, 0.6);

  const finGeo = new THREE.BoxGeometry(0.1, 0.95, 1.35);
  [-1, 1].forEach((side) => {
    const fin = add(finGeo, hullAccent, side * 0.78, 0.45, 1.25);
    fin.rotation.z = side * -0.42;
    fin.rotation.y = side * 0.08;
  });

  const canopyGeo = new THREE.SphereGeometry(0.55, 16, 12).scale(0.85, 0.56, 2.15);
  add(canopyGeo, canopyMat, 0, 0.34, -0.65);

  // Swept delta wings (extruded outline)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.45, 1.15);
  wingShape.lineTo(3.45, -0.55);
  wingShape.lineTo(3.3, -1.25);
  wingShape.lineTo(0.55, -0.95);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2
  }).rotateX(-Math.PI / 2);
  const rightWing = add(wingGeo, hullPrimary, 0, -0.04, 0.35);
  rightWing.rotation.z = -0.09;
  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  leftWing.rotation.z = 0.09;
  group.add(leftWing);

  // Wing trim, cannons, nav lights
  const stripGeo = new THREE.BoxGeometry(2.45, 0.05, 0.11);
  const podGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.85, 8).rotateX(Math.PI / 2);
  const muzzleGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8).rotateX(Math.PI / 2);
  const bulbGeo = new THREE.SphereGeometry(0.11, 8, 8);
  [-1, 1].forEach((side) => {
    const strip = add(stripGeo, neonMat, side * 1.9, 0.03, 0.42);
    strip.rotation.y = side * 0.49;
    strip.rotation.z = side * -0.08;
    add(podGeo, hullDark, side * 1.85, -0.15, -0.45);
    add(muzzleGeo, neonMat, side * 1.85, -0.15, -1.45);

    const bulb = add(bulbGeo, new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2e63 : 0x10ff9c }), side * 3.38, -0.22, 1.15);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: side < 0 ? assets.glow.red : assets.glow.emerald,
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sprite.scale.set(1.15, 1.15, 1);
    bulb.add(sprite);
    wingtipLights.push(sprite);
  });

  // Twin engines with flame cones
  const nacelleGeo = new THREE.CylinderGeometry(0.32, 0.38, 1.5, 12).rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.28, 0.055, 8, 20);
  const outerFlameGeo = new THREE.ConeGeometry(0.27, 1.85, 12).rotateX(Math.PI / 2).translate(0, 0, 0.92);
  const innerFlameGeo = new THREE.ConeGeometry(0.14, 1.15, 10).rotateX(Math.PI / 2).translate(0, 0, 0.56);
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false
  });
  [-0.62, 0.62].forEach((x) => {
    add(nacelleGeo, hullDark, x, -0.02, 1.45);
    add(ringGeo, neonMat, x, -0.02, 2.2);

    const flame = new THREE.Group();
    flame.position.set(x, -0.02, 2.22);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x00d9ff, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false
    });
    flame.add(new THREE.Mesh(outerFlameGeo, outerMat));
    flame.add(new THREE.Mesh(innerFlameGeo, innerFlameMat));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: assets.glow.cyan, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glow.scale.set(2.1, 2.1, 1);
    glow.position.set(0, 0, 0.15);
    flame.add(glow);
    group.add(flame);
    thrusters.push({ group: flame, outerMat });
    engineGlows.push(glow);
  });

  const engineLight = new THREE.PointLight(0x00e5ff, 2.2, 18);
  engineLight.position.set(0, 0.1, 2.7);
  group.add(engineLight);

  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.2, 2),
    new THREE.MeshBasicMaterial({
      color: 0x00f0ff, wireframe: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  group.add(shield);

  return { group, thrusters, engineGlows, engineLight, shield, wingtipLights };
}

export function animateEngines(ship, boosting, time) {
  const flicker = 0.88 + Math.random() * 0.28;
  const length = (boosting ? 2.25 : 1) * flicker;
  const width = boosting ? 1.32 : 1;
  for (const f of ship.thrusters) {
    f.group.scale.set(width, width, length);
    f.outerMat.color.setHex(boosting ? 0x62f6ff : 0x00c8ff);
  }
  for (const spr of ship.engineGlows) {
    const s = (boosting ? 3.2 : 1.95) * (0.92 + Math.random() * 0.16);
    spr.scale.set(s, s, 1);
  }
  ship.engineLight.intensity = boosting ? 3.8 : 2.1;
  const strobe = 0.55 + Math.sin(time * 7.5) * 0.35;
  for (const l of ship.wingtipLights) l.material.opacity = strobe;
}
