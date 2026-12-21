import fs from "node:fs";
import path from "node:path";

export async function fetchSonarQubeQualityGate(projectKey) {
  try {
    const res = await fetch(`https://sonarcloud.io/api/qualitygates/project_status?projectKey=${projectKey}`);
    if (!res.ok) return { status: "ERROR", statusCode: res.status };
    return await res.json();
  } catch (err) {
    return { status: "ERROR", message: err.message };
  }
}
