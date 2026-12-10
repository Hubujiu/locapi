"""Compare the effective main protection with the checked-in ruleset using read-only GitHub API requests."""

import argparse
import json
import subprocess
from pathlib import Path


def check(template, configured, effective, branch):
    for field in ("name", "target", "enforcement", "conditions", "bypass_actors"):
        if configured.get(field) != template[field]:
            raise ValueError(f"Ruleset drift in {field}")
    if branch.get("protected") is not True:
        raise ValueError("main is unprotected")
    rules = {rule["type"]: rule for rule in effective if rule["ruleset_id"] == configured["id"]}
    if set(rules) != {rule["type"] for rule in template["rules"]}:
        raise ValueError("Effective rule types differ")
    for rule in template["rules"]:
        got = rules[rule["type"]].get("parameters", {})
        for key, value in rule.get("parameters", {}).items():
            if got.get(key) != value:
                raise ValueError(f"Effective rule drift in {rule['type']}.{key}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="Hubujiu/local-api-workbench")
    args = parser.parse_args()

    def get(path):
        return json.loads(subprocess.check_output(["gh", "api", f"repos/{args.repo}/{path}"]))

    template_path = Path(__file__).resolve().parents[2] / ".github/rulesets/main-protection.json"
    template = json.loads(template_path.read_bytes())
    matches = [rule for rule in get("rulesets?per_page=100") if rule["name"] == template["name"]]
    if len(matches) != 1:
        raise ValueError(f"Expected one ruleset named {template['name']}, found {len(matches)}")
    configured = get(f"rulesets/{matches[0]['id']}")
    effective = get("rules/branches/main")
    branch = get("branches/main")
    check(template, configured, effective, branch)
    print(json.dumps({"repository": args.repo, "ruleset": configured["id"], "main": branch["commit"]["sha"],
                      "protected": branch["protected"], "verified": [rule["type"] for rule in template["rules"]]}))


if __name__ == "__main__":
    main()
