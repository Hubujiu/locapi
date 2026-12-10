"""Verify historical source observations in the archived Offline2 2.0.0 Linux package."""

import argparse
import hashlib
import io
import json
import re
import struct
import tarfile
from pathlib import Path

from offline2_response_witnesses import RESPONSE_SENDER_RANGES, RESPONSE_RENDERER_RANGES, RESPONSE_WORK_MARKERS
URL = "https://cdn-offline.apipost.net/dl/2.0.0/Apipost-offline_linux_x64_2.0.0.deb"
PACKAGE_SHA = "7c66b8963960dd22a384072ecb714c9d8ba1164bb2ecd8f2d90d325fa3d83942"
MEMBERS = {
    "mock.asar": ("server.js", 98308536, 34899, "317c5e22d425790f4ee677ab6b9d5e4a5bbe0c6d3bf0c943e0c4e7f9c339ff88"),
    "work.asar": ("index-0d1d8198fa5a.js", 8417187, 3816947, "20bb6e21fd678ead16bd91807dc9623b8cd3e7019d44ac874a167c31a37f39fb"),
    "send.asar": ("index.js", 194975, 59983892, "5dabd6d0b85214084895a7044f9b045bb005cb010ecec156e98cf883a914ceff"),
}
RENDERER_CHUNKS = [
    ("1550.0381c5a8bb4d.js", 1349581, 145029, "e3ebd9a4f65ffc2ef0fdb1efa228a198eac9334b23d3bb8e8dedbfdbaca30adb", [
        (81847, 82259, ["keyword", "parent_id", "e.name", "e.method", "e.url", "toLowerCase()", "includes(r)"]),
        (83345, 83690, ["target_ids.map", "!0===n.confirm", "xr(t,!0)", "et.H_", "deleted:r.length", "target_ids:r"]),
        (109570, 109760, ["apipost_list_apis", "apipost_get_api_detail", "apipost_delete_apis"]),
        (111040, 111320, ["Ar(r)", "{apis:o}", "Or(r)", "{api:c}", "Sr(r)"]),
    ]),
    ("9269.86937a8833e2.js", 7371765, 10043, "1dc0abb4ab0da703cdd6bdd559e4f5f7b202d3be62792340a4ffe63302341e97", [
        (7266, 8115, ["693453:", 'addonAfter:"ms"', "data:n.data||0", "value:n.data", "data:e"]),
        (9950, 10042, ["WAIT", "data:1e3"]),
    ] + RESPONSE_RENDERER_RANGES),
]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def chunk_witnesses(data, base, header):
    verified = []
    for name, expected_offset, length, sha, markers in RENDERER_CHUNKS:
        member = header["files"][name]
        offset = base + int(member["offset"])
        raw = data[offset:offset + member["size"]]
        require((offset, len(raw), digest(raw)) == (expected_offset, length, sha), name)
        source = raw.decode("utf-8").replace("\r\n", "\n")
        for start, stop, words in markers:
            require(all(word in source[start:stop] for word in words), f"{name} offset {start}")
        verified.append({"member": name, "member_sha256": sha, "byte_offset": offset, "bytes": length,
                         "verified_character_ranges": [[start, stop] for start, stop, _ in markers]})
    return verified


def data_archive(package):
    require(package[:8] == b"!<arch>\n", "Malformed Debian archive")
    pos = 8
    while pos < len(package):
        header = package[pos:pos + 60]
        size = int(header[48:58])
        pos += 60
        if header[:16].strip().rstrip(b"/").startswith(b"data.tar."):
            return io.BytesIO(package[pos:pos + size])
        pos += size + size % 2
    raise ValueError("Missing data archive")


def verify_text(archive, source):
    offsets = []
    jwt_offsets = {
        "work.asar": [(2302535, 2305315), (2732870, 2796921)],
        "send.asar": [(10042300, 10044727), (27858600, 28066153), (27862900, 28070453)],
    }
    for char, byte in jwt_offsets.get(archive, []):
        require(len(source[:char].encode("utf-8")) == byte, f"{archive} UTF-8 offset {char}")
    if archive == "mock.asar":
        lines = source.splitlines()
        for line, checks in {
            100: ["JSON.stringify"], 242: ["mock_method"], 245: ["expect.schema"],
            251: ["mockMethod === 1"], 297: ["_.toString"], 322: ["_.toString"],
            331: ["JSON5.parse", "raw"], 334: ["res.end", "raw"],
        }.items():
            require(all(token in lines[line-1] for token in checks), f"Mock line {line}")
            offsets.append(line)
    elif archive == "work.asar":
        for offset, checks in ({
            2626825: ["38091:"], 3384176: ["161822:"], 2711743: ["258928:"], 3489029: ["526737:"],
            2628945: ["projectRead", "settings", ".json"], 2629298: ["projectWrite", "settings", ".json"],
            2640625: ["h(n,t,[])", "Array.isArray"], 2640934: ["g(n,t,r)"],
            3389339: ["desc_list"], 3389707: ["desc_list", "id:e.id", "n.project_id"],
            2717173: ["desc_list"], 2717555: ["describe_library"],
            3499445: ["e.key", "e.description", "id:(0,o.aL)()", "project_id:n"],
            3382161: ["code_list"], 3382327: ["code_list"], 2717129: ["code_list"],
            2717476: ["codes:P||[]"], 3497839: ["code_number:t", "code_msg:void 0===r"], 2721099: ["codes:(0,w.hj)(k)"],
            2561661: ["977835:", "H_:function(){return R}"], 2571060: ["parent_id", "target_id", "new Set(t)"],
            2571270: ["h.has(j)", "h.add(j)", "g.push(j)"], 2571440: ["skipTrash", "trash/index.json"],
            2571750: ["trash/items", "target_id", "project_id"], 2730405: ['target_type:"doc"', "description:"],
            2302460: ["addTokenTo:", "algorithm:", "secret:", "isSecretBase64Encoded:", "headerPrefix:", "queryParamKey:"],
            2732850: ["addTokenTo:", "algorithm:", "secret:", "isSecretBase64Encoded:", "headerPrefix:", "queryParamKey:"],
        } | WORK_IMPORT_CHECKS | RESPONSE_WORK_MARKERS).items():
            require(all(token in source[offset:offset + 384] for token in checks), f"Renderer offset {offset}")
            offsets.append(offset)
    else:
        for start, end, tokens in [
            (33582811, 33582895, ['case"wait"', "toInteger(e?.data)", "a>0", "sleep("]),
            (10042300, 10044600, ['customAuth["jwt"]', "authMap.secret", '|| "HS256"', "isSecretBase64Encoded"]),
            (27858500, 27859600, ["ADD_TOKEN_TO_TARGETS.HEADER", "queryParamKey", "addHeader", "headerPrefix"]),
            (27862280, 27864790, ["AUTH_KEYS.PRIVATE_KEY", "!isHsAlgorithm", "JSON.parse(trimmedPayload)", "new jose.SignJWT(payload)"]),
            (9946550, 9946742, ["cnonce", "opaque", "disableRetryRequest: false"]),
            (33608200, 33608950, ['nc:"nonceCount"', 'cnonce:"clientNonce"', 'disableRetryRequest:"disableRetryRequest"']),
            (27820750, 27821300, ["auth.get('nonce') && auth.get('realm')"]),
            (27822040, 27822250, ["code === 401 || code === 403", "authHeader"]),
            (27826470, 27826630, ["!params.username || !params.realm", "return done()"]),
            (33608834, 33609346, ['"oauth1"', "request.auth"]),
            (27885035, 27893300, ["addAuthDataToRequest", "addParamsToHeader", "includeBodyHash", "addEmptyParamsToSign", "disableHeaderEncoding"]),
            (9946742, 9947288, ["oauth1", "signatureMethod", "includeBodyHash", "addParamsToHeader"]),
            (33562972, 33563300, ["splitCookieString", "indexOf('=')", "slice(0, index)", "slice(index + 1)"]),
            (33572150, 33572950, ["response.cookies", "set-cookie", "splitCookieString", "decodeURIComponent", "catch"]),
            (33593575, 33593780, ["tempVars", "variables", "envVars", "environment", "globalVars", "globals"]),
            (33593780, 33593934, ["requestHeader", "request?.headers"]),
            (33593934, 33594460, ["requestBody", "request?.request_bodys", "JSON5.parse"]),
            (33595178, 33595333, ["responseCookie", "response.cookies"]),
            (33595333, 33595486, ["responseCode", "pm.response.code"]),
            (33595486, 33595647, ["responseTime", "pm.response.responseTime"]),
            (33595647, 33595830, ["responseSize", "pm.response.responseSize"]),
            (33595915, 33596555, ["requestHeader", "toLower", "trim", "expression"]),
            (33596555, 33597160, ["requestBody", "jsonpath.value", "trim", "expression"]),
            (33598711, 33599199, ["responseCookie", "pickVars", "expression", "trim", "varSource"]),
            (33599199, 33599920, ["responseCode", "responseTime", "responseSize", "trim", "name", "varSource"]),
        ] + EXTRA_SENDER_MARKERS + RESPONSE_SENDER_RANGES:
            require(all(token in source[start:end] for token in tokens), f"Execution bundle offset {start}")
            offsets.append([start, end])
    return offsets


def verify(path):
    package = path.read_bytes()
    require(digest(package) == PACKAGE_SHA, "Unexpected installer digest")
    result = {}
    with tarfile.open(fileobj=data_archive(package), mode="r|*") as tar:
        for entry in tar:
            name = entry.name.rsplit("/", 1)[-1]
            if entry.name.endswith("/resources/app/utils/mcp-stdio.js") and entry.isfile():
                data = tar.extractfile(entry).read()
                sha = "fbefc4fbf22df36955378847acf39d73ffd6ab2a74b65cce5a9bdd053573751e"
                require(digest(data) == sha, name)
                lines = data.decode("utf-8").splitlines()
                checks = {26: "apipost_list_apis", 32: "parent_id", 33: "keyword", 39: "apipost_get_api_detail",
                          83: "apipost_delete_apis", 89: "target_ids", 90: "confirm", 92: "required:"}
                require(all(token in lines[n-1] for n, token in checks.items()), name)
                tools = re.findall(r"^\s+name: '(apipost_\w+)',", "\n".join(lines), flags=re.M)
                require(len(tools) == len(set(tools)) == 30, "Original stdio tool declarations")
                result[name] = {"member_sha256": sha, "bytes": len(data), "verified_lines": list(checks),
                                "tool_names": sorted(tools)}
                continue
            if name not in MEMBERS or not entry.isfile():
                continue
            data = tar.extractfile(entry).read()
            expected_name, expected_offset, expected_size, expected_sha = MEMBERS[name]
            size = struct.unpack_from("<I", data, 12)[0]
            header = json.loads(data[16:16 + size])
            member = header["files"][expected_name]
            offset = 8 + struct.unpack_from("<I", data, 4)[0] + int(member["offset"])
            raw = data[offset:offset + member["size"]]
            require((offset, len(raw), digest(raw)) == (expected_offset, expected_size, expected_sha), name)
            if name == "mock.asar":
                require(digest(data) == "615038524b769a7bd5233ae200fb263e13195ef814f38c7fa00a105ee9cfdee8", name)
            result[name] = {
                "archive_sha256": digest(data), "member": expected_name, "member_sha256": expected_sha,
                "byte_offset": offset, "bytes": len(raw),
                "verified_lines_or_character_offsets": verify_text(name, raw.decode("utf-8").replace("\r\n", "\n")),
            }
            if name == "work.asar":
                result[name]["additional_members"] = chunk_witnesses(data, 8 + struct.unpack_from("<I", data, 4)[0], header)
                result[name]["oauth_byte_ranges"] = oauth_renderer_witnesses(data, header, raw)
    require(result.keys() == MEMBERS.keys() | {"mcp-stdio.js"}, "Incomplete archive")
    return {"url": URL, "package_sha256": PACKAGE_SHA, "verified": result}


EXTRA_SENDER_MARKERS = [
    (33601767, 33601900, ['["header","body","query","cookie"]', "parameter"]),
    (33611539, 33611685, ["request.body.mode", "form-data"]),
    (33611786, 33611955, ["request.body.parameter", "is_checked", "form-data"]),
    (33613405, 33613461, ["disableBodyPruning:!0"]),
    (9948640, 9948830, ["ntlm:", "username:", "workstation:", "disableRetryRequest: false"]),
    (33608834, 33609100, ['case"ntlm"', "request.auth"]),
    (27867404, 27867750, ["ntlmUtil", "NEGOTIATE", "DISABLE_RETRY_REQUEST"]),
    (27868393, 27869160, ["parseParametersFromUsername", ".split"]),
    (27871863, 27871974, ["auth.get(DISABLE_RETRY_REQUEST)", "done(null, true)"]),
    (27872720, 27872860, ["401", "403"]),
    (27879276, 27879800, ["computeBodyHash", "crypto.createHash", "hash.digest"]),
    (27889330, 27889560, ["PUT", "POST"]),
    (9947302, 9948250, ["oauth2:", "addTokenTo", "headerPrefix", "access_token"]),
    (33609530, 33610450, ["access_token", "addTokenTo", "queryParams", "headerPrefix"]),
    (33613280, 33613800, ["new G.Item", "request:b"]),
    (26281200, 26282100, ["update (url)", "query"]),
    (26225408, 26226100, ["_postman_propertyAllowsMultipleValues: true", "query"]),
    (27928600, 27929400, ["urlEncoder.toLegacyNodeUrl", "request.url.toString(true)"]),
    (32927000, 32927600, ["function parseQueryString", "parts"]),
    (10043444, 10044480, ["asap", "HS256", "privateKey", "iss", "sub", "aud", "claims", "exp", "kid"]),
    (27785616, 27786030, ["ASAP_PARAMETERS", "3600", "RS256", "privateKey", "exp"]),
    (27790600, 27792600, ["setAudience", "setExpirationTime", "currentTimeStamp", "claims.jti", "privateKey"]),
]


def oauth_renderer_witnesses(data, header, main):
    member = header["files"]["9108.9075c9800ffe.js"]
    offset = 8 + struct.unpack_from("<I", data, 4)[0] + int(member["offset"])
    chunk = data[offset:offset + member["size"]]
    sha = "6ce5ed1b3b0aaf8b4f7adf5ad4bc0ea814bc91618ed8d27aa55a97e3ff4656ff"
    require((offset, len(chunk), digest(chunk)) == (7312820, 42278, sha), "OAuth renderer member")
    checks = [
        (chunk, 14030, 14950, ["clientId", ".uid", "getOauthRefreshData", "updateOauthRefreshData"]),
        (chunk, 15380, 17121, ["accessTokenUrl", "authorization_code", "code_verifier", "redirect_uri"]),
        (chunk, 21084, 23390, ["authUrl", "code_challenge", "state", "grant_type"]),
        (chunk, 24642, 26893, ["refreshTokenUrl", "refresh_token", "redirect_uri"]),
        (chunk, 26893, 28580, ["grant_type", "authorization_code", "password"]),
        (main, 3768937, 3771200, ["proxy/fetch", "origin-url", "method"]),
        (main, 3641898, 3642600, ["oauthRefreshData", "updateOauthRefreshData", "getOauthRefreshData"]),
    ]
    for source, start, end, tokens in checks:
        require(all(token.encode() in source[start:end] for token in tokens), f"OAuth renderer bytes {start}")
    return {"member_sha256": sha, "ranges": [[start, end] for _, start, end, _ in checks]}


WORK_IMPORT_CHECKS = {
    2071650: ['"clear"', "api_cover_modal", "skipTrash:!0"],
    2072990: ['"both"', '"clear"', "api_cover_modal"],
    2073575: ['"folder"', "e.name", "e.parent_id", "n.target_id"],
    2074335: ['"ignore"', "e.method", "e.url", "new Set"],
    2074637: ['"url"', "e.method", "e.url", "e.parent_id"],
    2074900: ["V.get(t)", "D.set(e.target_id", "r.target_id"],
    2075725: ['"name"', "sample_cover_modal"],
    2076515: ['"sample_group"', "e.name", "e.target_id", "e.parent_id"],
    2077650: ["r.name", "r.target_id", "r.parent_id", "a.sample_id"],
    2078010: ['"name"', "model_cover_modal", "e.name", "e.model_id"],
    2079660: ["env_cover_modal", "t!==Ze.q7", "t=r.env_id"],
    2086655: ['env_cover_modal:i===cn.DI.ECHOAPI?f||"name":"both"'],
}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("deb", type=Path, help="Path to the original package at " + URL)
    print(json.dumps(verify(parser.parse_args().deb), indent=2))
