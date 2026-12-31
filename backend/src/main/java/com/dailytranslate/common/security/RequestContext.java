package com.dailytranslate.common.security;

import java.util.Map;

/**
 * Per-request authenticated user or isolated ephemeral guest ID stored in ThreadLocal.
 * Always cleared in finally inside AuthAndGuestFilter.
 */
public final class RequestContext {
    private static final ThreadLocal<String> USER_ID = ThreadLocal.withInitial(() -> "");
    private static final ThreadLocal<Map<String, String>> USER_INFO = new ThreadLocal<>();

    private RequestContext() {}

    public static void set(String userId, Map<String, String> userInfo) {
        USER_ID.set(userId == null ? "" : userId);
        USER_INFO.set(userInfo);
    }

    public static String getUserId() {
        return USER_ID.get();
    }

    public static Map<String, String> getUserInfo() {
        return USER_INFO.get();
    }

    public static boolean isEphemeralGuest() {
        String uid = USER_ID.get();
        return uid != null && uid.startsWith("guest_");
    }

    public static void clear() {
        USER_ID.remove();
        USER_INFO.remove();
    }
}
