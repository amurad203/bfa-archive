"""Mint HS256 JWTs for the local test gateway (TEST USE ONLY, throwaway secret).
usage: python3 -I tokens.py <secret> <role> [sub]"""
import base64, hashlib, hmac, json, sys, time
def b64(b): return base64.urlsafe_b64encode(b).rstrip(b'=').decode()
secret, role = sys.argv[1], sys.argv[2]
claims = {'role': role, 'iss': 'local-test', 'iat': int(time.time()), 'exp': int(time.time()) + 30 * 86400}
if len(sys.argv) > 3:
    claims.update(sub=sys.argv[3], aud='authenticated', email='admin@test.local')
h = b64(json.dumps({'alg': 'HS256', 'typ': 'JWT'}).encode())
p = b64(json.dumps(claims).encode())
sig = b64(hmac.new(secret.encode(), f'{h}.{p}'.encode(), hashlib.sha256).digest())
print(f'{h}.{p}.{sig}')
