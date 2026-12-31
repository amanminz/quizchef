package io.quizchef.security.infrastructure;

import io.quizchef.common.correlation.CorrelationKeys;
import io.quizchef.common.exception.UnauthorizedException;
import io.quizchef.identity.application.IdentitySessionQueryService;
import io.quizchef.identity.domain.Role;
import io.quizchef.identity.infrastructure.jwt.IdentityToken;
import io.quizchef.identity.infrastructure.jwt.InvalidTokenException;
import io.quizchef.identity.infrastructure.jwt.JwtTokenValidator;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authenticates requests carrying a bearer token.
 *
 * <p>Two checks, by design (RFC-002): the JWT is validated cryptographically
 * (stateless), then its {@code sessionId} claim is checked against the durable
 * IdentitySession. A revoked session invalidates every token issued for it —
 * no blacklist, no token store. Requests without a bearer token pass through
 * anonymously; authorization decides what anonymous may reach.
 *
 * <p>A token that fails either check authenticates nobody, and that is all it
 * does: the request continues anonymously, exactly as if the header were
 * absent. Refusing it here would refuse <em>public</em> endpoints too — this
 * filter runs before the {@link PublicEndpoints} rules — and signing in is a
 * public endpoint, so a browser still holding yesterday's token could never
 * exchange it for a new one. Protected endpoints stay closed because anonymous
 * cannot reach them; the reason is left on the request so
 * {@link ApiErrorAuthenticationEntryPoint} can say <em>why</em>.
 *
 * <p>The principal's roles come from that same session check — the
 * identity's <em>persisted</em> roles, not the token's issuance-time claim
 * — so a role granted mid-session (host onboarding) authorizes the very
 * next request without a new login. The claim remains accurate at issuance
 * and useful diagnostically; it is simply not the authority.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    private static final String BEARER_PREFIX = "Bearer ";

    /** Request attribute holding the {@link UnauthorizedException} for a presented but rejected token. */
    static final String REJECTED_TOKEN_ATTRIBUTE =
            JwtAuthenticationFilter.class.getName() + ".REJECTED_TOKEN";

    private final JwtTokenValidator tokenValidator;
    private final IdentitySessionQueryService sessionQueryService;

    public JwtAuthenticationFilter(JwtTokenValidator tokenValidator,
                                   IdentitySessionQueryService sessionQueryService) {
        this.tokenValidator = tokenValidator;
        this.sessionQueryService = sessionQueryService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            IdentityToken token = tokenValidator.validate(header.substring(BEARER_PREFIX.length()));
            Set<Role> roles = sessionQueryService
                    .activeSessionRoles(token.sessionId(), token.identityId())
                    .orElseThrow(InvalidTokenException::sessionRevoked);
            authenticate(token, roles);
        } catch (UnauthorizedException exception) {
            SecurityContextHolder.clearContext();
            // A structured operational event (Phase 3 PR #3 / RFC-011), logged
            // here rather than through `platform` — this module has no reason
            // to depend on it, and the catch block already exists.
            log.warn("security.invalid_jwt reason={}", exception.errorCode());
            request.setAttribute(REJECTED_TOKEN_ATTRIBUTE, exception);
        }

        filterChain.doFilter(request, response);
    }

    private void authenticate(IdentityToken token, Set<Role> roles) {
        IdentityPrincipal principal =
                new IdentityPrincipal(token.identityId(), token.identityType(), roles);
        List<SimpleGrantedAuthority> authorities = roles.stream()
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role.name()))
                .toList();
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(principal, null, authorities));
        // Every log line for the rest of this request can now be attributed
        // to an identity, without threading it through any method signature
        // (RFC-010). CorrelationIdFilter clears MDC at the end of the
        // request, so nothing here needs to remove it.
        MDC.put(CorrelationKeys.IDENTITY_ID_MDC_KEY, token.identityId().toString());
    }
}
