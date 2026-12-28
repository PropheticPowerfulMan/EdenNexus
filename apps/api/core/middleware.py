from ipaddress import ip_address

from django.conf import settings


class SecurityHeadersMiddleware:
    """Only the explicitly trusted edge may replace a peer address and protocol."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        meta = request.META
        forwarded = meta.pop("HTTP_X_FORWARDED_FOR", "")
        proto = meta.pop("HTTP_X_FORWARDED_PROTO", "")
        meta.pop("HTTP_X_REAL_IP", None)
        meta.pop("HTTP_X_FORWARDED_HOST", None)
        try:
            peer = ip_address(meta.get("REMOTE_ADDR", ""))
            if any(peer in net for net in settings.TRUSTED_PROXY_NETWORKS):
                if proto == "https":
                    meta["HTTP_X_FORWARDED_PROTO"] = proto
                if forwarded:
                    # Reject ambiguous lists. The final ingress must overwrite XFF.
                    meta["REMOTE_ADDR"] = str(ip_address(forwarded.strip()))
        except ValueError:
            pass
        response = self.get_response(request)
        response["Cache-Control"] = "no-store, private"
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response["Cross-Origin-Resource-Policy"] = "same-origin"
        response["X-Content-Type-Options"] = "nosniff"
        # Native admin form POSTs need their same-origin Origin header for
        # Django CSRF validation. Never send admin URLs to another origin.
        response["Referrer-Policy"] = "same-origin" if request.path.startswith("/admin/") else "no-referrer"
        if request.path.startswith("/api/"):
            response["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        else:
            response["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        return response
