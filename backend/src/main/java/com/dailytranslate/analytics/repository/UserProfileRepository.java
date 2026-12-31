package com.dailytranslate.analytics.repository;

import com.dailytranslate.analytics.entity.UserProfile;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserProfileRepository extends JpaRepository<UserProfile, String> {
}
