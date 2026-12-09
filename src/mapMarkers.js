export const riskColors = {
  Rendah: "#3d9361",
  Sedang: "#d9a13b",
  Tinggi: "#d65b57",
  "Belum dinilai": "#7f8e84",
};

export function riskColorFor(risk) {
  return riskColors[riskLabelFor(risk)];
}

export function riskLabelFor(risk) {
  const label = String(risk || "").trim();
  return Object.prototype.hasOwnProperty.call(riskColors, label) ? label : "Belum dinilai";
}
