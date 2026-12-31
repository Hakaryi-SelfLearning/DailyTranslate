package com.dailytranslate.settings.repository;

import com.dailytranslate.settings.entity.UserSetting;
import com.dailytranslate.settings.entity.UserSettingId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface UserSettingRepository extends JpaRepository<UserSetting, UserSettingId> {
    List<UserSetting> findByUserId(String userId);
    List<UserSetting> findByUserIdAndSettingKeyIn(String userId, Collection<String> keys);
}
