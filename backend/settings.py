from dataclasses import dataclass, field
import os
from pathlib import Path
import re

from dotenv import dotenv_values, load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent


class ConfigurationError(Exception):
    """Contains safe variable names only, never their values."""


def _tidb_prefix(user):
    prefix, dot, account = str(user or '').strip().partition('.')
    return prefix if dot and account and re.fullmatch(r'[A-Za-z0-9]+', prefix) else None


def _same_instance(host, user, other_host, other_user):
    """Fail closed if a shared host cannot be distinguished by TiDB prefixes."""
    if not other_host:
        return False
    if host.endswith('.tidbcloud.com') and other_host.endswith('.tidbcloud.com'):
        prefix, other_prefix = _tidb_prefix(user), _tidb_prefix(other_user)
        if prefix and other_prefix:
            return prefix == other_prefix
        return host == other_host
    return host == other_host


def _configured_runtime_user(values):
    """Read the explicitly named runtime identity, with legacy DB_USER fallback for identity checks."""
    return str(values.get('DB_RUNTIME_USER') or values.get('DB_USER') or '').strip()


@dataclass(frozen=True)
class Settings:
    profile: str = 'legacy'
    db_host: str = ""
    db_port: int = 4000
    db_user: str = ""
    db_password: str = field(default="", repr=False)
    database_role: str = "runtime"
    guest_auth_secret: str = field(default="", repr=False)
    db_name: str = "pikipick"
    db_ssl_ca: str = ""
    data_origin: str = "actual"
    allow_insecure_local: bool = False
    connect_timeout: int = 5
    data4library_api_key: str = field(default="", repr=False)
    llm_provider: str = ""
    llm_model: str = ""
    llm_api_base_url: str = ""
    llm_api_key: str = field(default="", repr=False)
    embedding_provider: str = "local_hash"
    embedding_model: str = "local-hash-embedding-v1"
    embedding_api_key: str = field(default="", repr=False)
    rag_vector_store_dir: str = str(BACKEND_DIR.parent / "data" / "rag_store")
    rag_pdf_dir: str = str(BACKEND_DIR.parent / "data" / "nuri_pdfs")
    rag_index_enabled: bool = False
    cors_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")

    @classmethod
    def from_env(cls, *, database_role: str = "runtime"):
        if database_role not in {"runtime", "audit", "migration"}:
            raise ConfigurationError("Database credential role is invalid")
        profile = os.getenv('PIKIPICK_ENV', '').strip().lower()
        if profile and profile not in {'local', 'development', 'production', 'test'}:
            raise ConfigurationError('PIKIPICK_ENV must be local, development, production, or test')
        if not profile and os.getenv('DB_TARGET_ENV', '').strip().lower() == 'production':
            raise ConfigurationError('Production target requires an explicit production profile')
        if not profile:
            # Compatibility path for the existing common development server.
            load_dotenv(BACKEND_DIR / '.env', override=False)
            values = os.environ
        else:
            source = os.getenv('PIKIPICK_CONFIG_SOURCE', 'file').strip().lower()
            if source == 'environment':
                values = os.environ
            elif source == 'file':
                path = BACKEND_DIR / {'local': '.env.local', 'development': '.env', 'production': '.env.production', 'test': '.env.test'}[profile]
                if not path.is_file():
                    raise ConfigurationError('Selected environment configuration file is missing')
                values = dotenv_values(path, interpolate=False)
                if any('${' in value for value in values.values() if isinstance(value, str)):
                    raise ConfigurationError('Variable interpolation is not allowed in profile files')
            else:
                raise ConfigurationError('PIKIPICK_CONFIG_SOURCE must be file or environment')
        def get(key, default=''):
            value = values.get(key)
            return default if value is None else str(value)
        role_prefix = {"runtime": "DB_RUNTIME", "audit": "DB_AUDIT",
                       "migration": "DB_MIGRATION"}[database_role]
        target_profile = os.getenv('DB_TARGET_ENV', '').strip().lower()
        legacy_local_runtime = not profile and target_profile not in {"development", "production", "test"}
        if database_role == "runtime" and (profile == "local" or legacy_local_runtime):
            # Preserve local/legacy runtime configuration only. Remote profiles
            # must explicitly provide DB_RUNTIME_*; they never inherit a
            # migration or administrative credential.
            db_user = get("DB_RUNTIME_USER").strip() or get("DB_USER").strip()
            db_password = get("DB_RUNTIME_PASSWORD") or get("DB_PASSWORD")
        else:
            db_user = get(f"{role_prefix}_USER").strip()
            db_password = get(f"{role_prefix}_PASSWORD")
            if not db_user or not db_password:
                raise ConfigurationError(f"Required {role_prefix}_USER and {role_prefix}_PASSWORD are missing")
        try:
            port = int(get('DB_PORT', '4000'))
            timeout = int(get('DB_CONNECT_TIMEOUT', '5'))
        except ValueError:
            raise ConfigurationError("DB_PORT and DB_CONNECT_TIMEOUT must be integers") from None
        if not 1 <= port <= 65535 or not 1 <= timeout <= 30:
            raise ConfigurationError("DB_PORT or DB_CONNECT_TIMEOUT is out of range")
        data_origin = get('PIKIPICK_DATA_ORIGIN', 'actual').strip().lower()
        if data_origin not in {'actual', 'synthetic'}:
            raise ConfigurationError('PIKIPICK_DATA_ORIGIN must be actual or synthetic')
        result = cls(
            profile=profile or 'legacy',
            db_host=get('DB_HOST').strip(), db_port=port,
            db_user=db_user, db_password=db_password, database_role=database_role,
            guest_auth_secret=get('GUEST_AUTH_SECRET').strip(),
            db_name=get('DB_NAME', 'pikipick').strip(), db_ssl_ca=get('DB_SSL_CA').strip(),
            data_origin=data_origin, connect_timeout=timeout,
            allow_insecure_local=get('DB_ALLOW_INSECURE_LOCAL').strip() == '1',
            data4library_api_key=get('DATA4LIBRARY_API_KEY').strip(),
            llm_provider=get('LLM_PROVIDER').strip(), llm_model=get('LLM_MODEL').strip(),
            llm_api_base_url=get('LLM_API_BASE_URL').strip(), llm_api_key=get('LLM_API_KEY').strip(),
            embedding_provider=get('EMBEDDING_PROVIDER', 'local_hash').strip() or 'local_hash',
            embedding_model=get('EMBEDDING_MODEL', 'local-hash-embedding-v1').strip() or 'local-hash-embedding-v1',
            embedding_api_key=get('EMBEDDING_API_KEY').strip(),
            rag_vector_store_dir=get('RAG_VECTOR_STORE_DIR', str(BACKEND_DIR.parent / 'data' / 'rag_store')).strip(),
            rag_pdf_dir=get('RAG_PDF_DIR', str(BACKEND_DIR.parent / 'data' / 'nuri_pdfs')).strip(),
            rag_index_enabled=get('RAG_INDEX_ENABLED').strip() == '1',
            cors_origins=tuple(x.strip() for x in get('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',') if x.strip()),
        )
        if not profile:
            if get('DB_TARGET_ENV').strip().lower() == 'production':
                raise ConfigurationError('Production target requires an explicit production profile')
            prod_path = BACKEND_DIR / '.env.production'
            prod = dotenv_values(prod_path, interpolate=False) if prod_path.is_file() else {}
            prod_hosts = {str(prod.get(k) or '').strip().rstrip('.').lower() for k in ('DB_EXPECTED_HOST', 'DB_HOST')} - {''}
            if any(_same_instance(result.db_host.strip().rstrip('.').lower(), result.db_user, h,
                                   _configured_runtime_user(prod)) for h in prod_hosts):
                raise ConfigurationError('Production target requires an explicit production profile')
        if profile:
            if profile in {'production', 'test'}:
                required = ('DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_SSL_CA')
                if any(not get(key).strip() or get(key).strip().upper().startswith(('YOUR_', 'REPLACE_')) for key in required):
                    raise ConfigurationError('Production database configuration is incomplete')
                if not result.db_user or not result.db_password:
                    raise ConfigurationError('Selected database role credentials are incomplete')
                if len(result.guest_auth_secret) < 32:
                    raise ConfigurationError('Production guest authentication secret is incomplete')
                if get('DB_TARGET_ENV').strip() != profile:
                    raise ConfigurationError('Target environment marker is missing or invalid')
            result.validate_database()
            loopbacks = {'localhost', '127.0.0.1', '::1'}
            host = result.db_host.rstrip('.').lower()
            if profile == 'local' and host not in loopbacks:
                raise ConfigurationError('Local profile requires a loopback DB_HOST')
            if profile == 'test':
                if host in loopbacks or result.allow_insecure_local or not host.endswith('.tidbcloud.com'):
                    raise ConfigurationError('Test requires a verified remote TiDB TLS target')
                if result.db_name.lower() in {'sys', 'mysql', 'information_schema', 'performance_schema', 'metrics_schema'}:
                    raise ConfigurationError('Test requires a dedicated application database')
                prefix = _tidb_prefix(result.db_user)
                if not prefix or prefix != get('DB_EXPECTED_INSTANCE_PREFIX').strip():
                    raise ConfigurationError('Test instance prefix is missing or mismatched')
                if (host, str(result.db_port), result.db_name) != (get('DB_EXPECTED_HOST').strip().rstrip('.').lower(), get('DB_EXPECTED_PORT').strip(), get('DB_EXPECTED_NAME').strip()):
                    raise ConfigurationError('Test target identity does not match')
                for config_name in ('.env', '.env.production'):
                    config_path = BACKEND_DIR / config_name
                    config = dotenv_values(config_path, interpolate=False) if config_path.is_file() else {}
                    other_host = str(config.get('DB_HOST') or '').strip().rstrip('.').lower()
                    other_prefix = _tidb_prefix(_configured_runtime_user(config))
                    if not other_host or not other_prefix or not other_host.endswith('.tidbcloud.com'):
                        raise ConfigurationError('Cannot identify development and production instances')
                    if config_name == '.env.production' and other_prefix != str(config.get('DB_EXPECTED_INSTANCE_PREFIX') or '').strip():
                        raise ConfigurationError('Cannot verify production instance identity')
                    if prefix == other_prefix:
                        raise ConfigurationError('Test instance matches a protected instance')
            if profile == 'production':
                if host in loopbacks or result.allow_insecure_local:
                    raise ConfigurationError('Production requires a remote TLS database')
                expected_host = get('DB_EXPECTED_HOST').strip().rstrip('.').lower()
                expected_name = get('DB_EXPECTED_NAME').strip()
                expected_port = get('DB_EXPECTED_PORT').strip()
                if not expected_host or not expected_name or not expected_port:
                    raise ConfigurationError('Production target identity is incomplete')
                if (host, result.db_name, str(result.db_port)) != (expected_host, expected_name, expected_port):
                    raise ConfigurationError('Production target identity does not match')
                if host.endswith('.tidbcloud.com'):
                    expected_prefix = get('DB_EXPECTED_INSTANCE_PREFIX').strip()
                    if not expected_prefix or not re.fullmatch(r'[A-Za-z0-9]+', expected_prefix):
                        raise ConfigurationError('Production instance prefix is missing or invalid')
                    if _tidb_prefix(result.db_user) != expected_prefix:
                        raise ConfigurationError('Production instance prefix does not match')
                dev_path = BACKEND_DIR / '.env'
                dev = dotenv_values(dev_path, interpolate=False) if dev_path.is_file() else {}
                dev_host = str(dev.get('DB_HOST') or '').strip().rstrip('.').lower()
                if _same_instance(host, result.db_user, dev_host, _configured_runtime_user(dev)):
                    raise ConfigurationError('Production target matches the development instance')
            elif profile == 'development':
                prod_path = BACKEND_DIR / '.env.production'
                prod = dotenv_values(prod_path, interpolate=False) if prod_path.is_file() else {}
                prod_hosts = {str(prod.get(k) or '').strip().rstrip('.').lower() for k in ('DB_EXPECTED_HOST', 'DB_HOST')} - {''}
                if any(_same_instance(host, result.db_user, h, _configured_runtime_user(prod)) for h in prod_hosts):
                    raise ConfigurationError('Development target matches the production instance')
        return result

    def validate_database(self):
        if self.allow_insecure_local:
            if self.db_host not in {"localhost", "127.0.0.1", "::1"}:
                raise ConfigurationError("DB_ALLOW_INSECURE_LOCAL is restricted to loopback hosts")
            missing = [key for key, value in {"DB_HOST": self.db_host, "DB_USER": self.db_user,
                                              "DB_PASSWORD": self.db_password, "DB_NAME": self.db_name}.items() if not value]
            if missing:
                raise ConfigurationError("Missing environment variables: " + ", ".join(missing))
            return None
        values = {"DB_HOST": self.db_host, "DB_USER": self.db_user,
                  "DB_PASSWORD": self.db_password, "DB_NAME": self.db_name,
                  "DB_SSL_CA": self.db_ssl_ca}
        missing = [key for key, value in values.items() if not value]
        if missing:
            raise ConfigurationError("Missing environment variables: " + ", ".join(missing))
        ca = Path(self.db_ssl_ca).expanduser()
        if not ca.is_absolute():
            ca = BACKEND_DIR / ca
        if not ca.is_file():
            raise ConfigurationError("DB_SSL_CA must point to an existing CA certificate file")
        return ca
