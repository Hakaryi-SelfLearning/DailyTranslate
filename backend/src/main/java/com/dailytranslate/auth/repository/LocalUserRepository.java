package com.dailytranslate.auth.repository;

import com.dailytranslate.auth.entity.LocalUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface LocalUserRepository extends JpaRepository<LocalUser, String> {
    Optional<LocalUser> findFirstByUsernameIgnoreCaseOrEmailIgnoreCase(String username, String email);
}
