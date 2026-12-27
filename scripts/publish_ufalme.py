"""Windows-only UFALME deployment trigger. No privileged login or arbitrary remote commands."""
import base64
import ctypes
import io
import os
from pathlib import Path
import sys
import paramiko
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization as ser

HOST = "78.24.250.103"
PIN = "AAAAC3NzaC1lZDI1NTE5AAAAIIerHZRIU/Rq7fCZJfEaR4PKxxGQmNFIsWSOLb91G+YC"
STORE = Path(os.environ["LOCALAPPDATA"]) / "UFALME Group" / "publish-128530.dpapi"


class Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.c_void_p)]


def windows(data, protect):
    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(buffer))
    result = Blob()
    api = ctypes.windll.crypt32
    call = api.CryptProtectData if protect else api.CryptUnprotectData
    if not call(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.memset(result.data, 0, result.size)
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(result.data))


def key(create=False):
    if create and not STORE.exists():
        STORE.parent.mkdir(parents=True, exist_ok=True)
        private = Ed25519PrivateKey.generate().private_bytes(
            ser.Encoding.PEM, ser.PrivateFormat.OpenSSH, ser.NoEncryption())
        encrypted = windows(private, True)
        with STORE.open("xb") as target:
            target.write(encrypted)
    return paramiko.Ed25519Key.from_private_key(io.StringIO(windows(STORE.read_bytes(), False).decode()))


def trigger(command):
    if command not in ("status", "publish"):
        raise ValueError("Expected status or publish")
    with paramiko.SSHClient() as client:
        client.get_host_keys().add(HOST, "ssh-ed25519", paramiko.PKey.from_type_string(
            "ssh-ed25519", base64.b64decode(PIN)))
        client.connect(HOST, username="ufpublish", pkey=key(), look_for_keys=False,
                       allow_agent=False, timeout=25, auth_timeout=30, banner_timeout=30)
        stdin, stdout, stderr = client.exec_command(command, timeout=40)
        stdin.close()
        text = stdout.read(200).decode().strip()
        if stdout.channel.recv_exit_status():
            raise RuntimeError("UFALME trigger denied")
        print(text)


if __name__ == "__main__":
    trigger(sys.argv[1] if len(sys.argv) == 2 else "status")
