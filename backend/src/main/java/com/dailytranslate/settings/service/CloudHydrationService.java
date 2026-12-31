package com.dailytranslate.settings.service;

public interface CloudHydrationService {
    void hydrateStudyLogs(String uid);
    void hydrateAttempts(String uid);
    void hydrateFlashcards(String uid);
    void hydrateSpeakingSessions(String uid);
    void hydrateAll(String uid);
}
