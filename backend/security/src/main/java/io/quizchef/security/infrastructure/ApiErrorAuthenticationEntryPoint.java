package io.quizchef.security.infrastructure;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.quizchef.common.api.ApiError;
import io.quizchef.common.exception.UnauthorizedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

/**
 * Answers unauthenticated requests to protected endpoints with the shared
 * {@link ApiError} format instead of Spring Security's default page.
 *
 * <p>When the caller did present a token and {@link JwtAuthenticationFilter}
 * rejected it, the response carries that reason — a client must be able to
 * tell an expired session from one that never signed in.
 */
@Component
public class ApiErrorAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final ObjectMapper objectMapper;

    public ApiErrorAuthenticationEntryPoint(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response,
                         AuthenticationException authException) throws IOException {
        UnauthorizedException reason = request.getAttribute(JwtAuthenticationFilter.REJECTED_TOKEN_ATTRIBUTE)
                instanceof UnauthorizedException rejected ? rejected : new UnauthorizedException();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(
                response.getOutputStream(),
                ApiError.of(reason.errorCode(), reason.getMessage()));
    }
}
