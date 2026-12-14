# Shared configuration boundary

Centralize stable cross-application lint, formatting and build configuration here when more than one consumer exists. The first release keeps application-specific configuration close to its application. Do not introduce a configuration package only to add indirection.

Secrets and environment-specific values are never committed in this directory.
