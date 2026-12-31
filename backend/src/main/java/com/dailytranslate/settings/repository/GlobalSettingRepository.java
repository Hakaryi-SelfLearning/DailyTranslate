package com.dailytranslate.settings.repository;

import com.dailytranslate.settings.entity.GlobalSetting;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface GlobalSettingRepository extends JpaRepository<GlobalSetting, String> {
    List<GlobalSetting> findBySettingKeyIn(Collection<String> keys);
}
