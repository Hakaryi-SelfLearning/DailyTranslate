package com.dailytranslate.common.security;

import com.dailytranslate.common.exception.ApiException;
import org.springframework.http.HttpStatus;

import java.net.InetAddress;
import java.net.URI;
import java.util.Locale;
import java.util.Set;

/**
 * Prevents Server-Side Request Forgery (SSRF — OWASP A01:2025) on RSS / arbitrary URL fetching.
 * Only allows http/https URLs resolving strictly to public IP addresses.
 */
public final class SsrfGuard {
    private static final Set<String> BLOCKED_HOSTS = Set.of(
            "localhost",
            "metadata.google.internal",
            "metadata",
            "169.254.169.254",
            "169.254.170.2",
            "169.254.170.23"
    );

    private SsrfGuard() {}

    public static URI validatePublicHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "URL không được để trống.");
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "URL không hợp lệ.");
        }

        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chỉ hỗ trợ URL giao thức http:// hoặc https://.");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "URL thiếu tên miền hợp lệ.");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if (BLOCKED_HOSTS.contains(lowerHost) || lowerHost.endsWith(".local") || lowerHost.endsWith(".internal")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "URL trỏ tới địa chỉ nội bộ bị chặn vì lý do bảo mật (SSRF).");
        }

        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Không thể phân giải tên miền của URL RSS.");
        }
        if (addresses.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Không tìm thấy địa chỉ IP cho URL RSS.");
        }

        for (InetAddress addr : addresses) {
            if (isBlockedAddress(addr)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "URL trỏ tới IP nội bộ/private bị chặn vì lý do bảo mật (SSRF).");
            }
        }
        return uri;
    }

    public static boolean isBlockedAddress(InetAddress addr) {
        if (addr.isAnyLocalAddress()
                || addr.isLoopbackAddress()
                || addr.isLinkLocalAddress()
                || addr.isSiteLocalAddress()
                || addr.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = addr.getAddress();
        if (bytes.length == 4) {
            int b0 = bytes[0] & 0xFF;
            int b1 = bytes[1] & 0xFF;
            // 0.0.0.0/8, 100.64.0.0/10 (CGNAT), 169.254.0.0/16 (link-local/metadata)
            if (b0 == 0 || (b0 == 100 && b1 >= 64 && b1 <= 127) || (b0 == 169 && b1 == 254)) {
                return true;
            }
        } else if (bytes.length == 16) {
            // IPv6 Unique Local Address fc00::/7
            int b0 = bytes[0] & 0xFF;
            if ((b0 & 0xFE) == 0xFC) {
                return true;
            }
        }
        return false;
    }
}
