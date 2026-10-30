#!/usr/bin/env python3
"""Offline, read-only IPA/AAB privacy inspection; never uploads or reads keys.

AAB manifest decoding follows AOSP tools/aapt2/Resources.proto (XmlNode,
XmlElement, XmlAttribute, Item and Primitive). Unknown protobuf fields are
skipped. Only manifest identity, permissions and privacy metadata are reported.
"""
import argparse
import hashlib
import json
import plistlib
import zipfile


def varint(data, offset):
    value = shift = 0
    while offset < len(data):
        byte = data[offset]
        offset += 1
        value |= (byte & 127) << shift
        if not byte & 128:
            return value, offset
        shift += 7
        if shift > 70:
            raise ValueError("Invalid protobuf varint")
    raise ValueError("Truncated protobuf varint")


def fields(data):
    offset = 0
    while offset < len(data):
        tag, offset = varint(data, offset)
        number, wire = tag >> 3, tag & 7
        if wire == 0:
            value, offset = varint(data, offset)
        elif wire == 2:
            size, offset = varint(data, offset)
            if offset + size > len(data):
                raise ValueError("Truncated protobuf field")
            value, offset = data[offset:offset + size], offset + size
        elif wire in (1, 5):
            size = 8 if wire == 1 else 4
            if offset + size > len(data):
                raise ValueError("Truncated protobuf fixed field")
            value, offset = data[offset:offset + size], offset + size
        else:
            raise ValueError(f"Unsupported protobuf wire type {wire}")
        yield number, value


def decoded_attribute(data):
    f = dict(fields(data))
    name = f.get(2, b"").decode()
    value = f.get(3, b"").decode()
    if value:
        return name, value
    # AAPT may omit the raw string but preserve a compiled primitive value.
    item = dict(fields(f[6])) if 6 in f else {}
    primitive = dict(fields(item[7])) if 7 in item else {}
    if 8 in primitive:
        return name, bool(primitive[8])
    if 6 in primitive:
        return name, primitive[6]
    if 7 in primitive:
        return name, primitive[7]
    return name, value


def xml_elements(node):
    for key, element in fields(node):
        if key != 1:
            continue
        element_fields = list(fields(element))
        name = next(v.decode() for k, v in element_fields if k == 3)
        attrs = dict(decoded_attribute(v) for k, v in element_fields if k == 4)
        yield name, attrs
        for k, child in element_fields:
            if k == 5:
                yield from xml_elements(child)


def inspect(path):
    result = {"archiveSha256": hashlib.file_digest(open(path, "rb"), "sha256").hexdigest()}
    with zipfile.ZipFile(path) as archive:
        if path.lower().endswith(".ipa"):
            paths = [p for p in archive.namelist()
                     if p.startswith("Payload/") and p.endswith(".app/Info.plist") and p.count("/") == 2]
            if len(paths) != 1:
                raise ValueError("Expected one main application")
            root = paths[0][:-len("Info.plist")]
            info = plistlib.loads(archive.read(paths[0]))
            result["platform"] = "IOS"
            result["identity"] = {k: info[k] for k in
                                  ["CFBundleIdentifier", "CFBundleShortVersionString", "CFBundleVersion"]}
            result["privacySettings"] = {k: v for k, v in info.items() if
                                         k.startswith(("FIREBASE_ANALYTICS_", "GOOGLE_ANALYTICS_"))}
            result["privacy"] = plistlib.loads(archive.read(root + "PrivacyInfo.xcprivacy"))
            result["attUsageDescriptionPresent"] = "NSUserTrackingUsageDescription" in info
        else:
            manifests = [p for p in archive.namelist() if p.endswith("/manifest/AndroidManifest.xml")]
            if "base/manifest/AndroidManifest.xml" not in manifests:
                raise ValueError("Expected a base AAB protobuf manifest")
            result["platform"] = "ANDROID"
            result["modules"] = {}
            for path in manifests:
                nodes = list(xml_elements(archive.read(path)))
                identity = next(a for n, a in nodes if n == "manifest")
                permissions = [a["name"] for n, a in nodes if n.startswith("uses-permission") and "name" in a]
                metadata = {a["name"]: a.get("value", a.get("resource")) for n, a in nodes
                            if n == "meta-data" and (
                                str(a.get("name", "")).startswith(
                                    ("firebase_analytics_collection_", "google_analytics_"))
                                or a.get("name") == "firebase_data_collection_default_enabled")}
                result["modules"][path.split("/")[0]] = {
                    "identity": {k: v for k, v in identity.items()
                                 if k in ["package", "versionCode", "versionName"]},
                    "permissions": permissions,
                    "privacyMetadata": metadata,
                    "advertisingPermissions": [p for p in permissions if
                        p in ["com.google.android.gms.permission.AD_ID",
                              "android.permission.ACCESS_ADSERVICES_AD_ID",
                              "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
                              "android.permission.ACCESS_ADSERVICES_TOPICS"]],
                }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    args = parser.parse_args()
    print(json.dumps(inspect(args.archive), indent=2))
