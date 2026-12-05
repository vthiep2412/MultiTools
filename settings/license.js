const licenseEl = document.getElementById('licenseText');

async function loadLicense() {
  try {
    const res = await fetch('../LICENSE');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    licenseEl.textContent = await res.text();
  } catch (err) {
    licenseEl.textContent = `Unable to load LICENSE (${err.message}).`;
  }
}

loadLicense();
