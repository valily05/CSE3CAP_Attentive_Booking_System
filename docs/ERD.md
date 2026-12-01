# Attentive system ERD

This ERD is based on the PostgreSQL schema after migrations `0001` through `0012`. `PK`, `FK`, and `UK` mark primary, foreign, and unique keys. Optional foreign keys are shown as optional relationships. The `setting` and `urgent_request_limit` tables are standalone configuration/rate-limit records.

## Accounts, directory, and appointment scheduling

```mermaid
erDiagram
    app_user {
        uuid id PK
        text email UK
        text role
        timestamptz email_verified_at
        timestamptz created_at
    }
    auth_session {
        bytea token_hash PK
        uuid user_id FK
        timestamptz expires_at
    }
    email_token {
        bytea token_hash PK
        uuid user_id FK
        text purpose
        timestamptz expires_at
        timestamptz used_at
    }
    profile_email_change {
        uuid user_id PK
        text email
        bytea token_hash UK
        timestamptz expires_at
    }
    client {
        uuid id PK
        uuid user_id UK
        text name
        text email
        text phone
        boolean agreed_to_messages
        boolean unsubscribed
        text locale
        text residence_country
        text residence_city
        text residence_timezone
    }
    psychologist {
        uuid id PK
        uuid user_id UK
        text name
        text title
        text specialty
        text_array session_types
        boolean active
        jsonb directory_metadata
    }
    service {
        text id PK
        text name
        int length_minutes
        text age_group
        text category_id
        boolean active
    }
    location {
        text id PK
        text name
        boolean active
        text address
        text maps_url
    }
    psychologist_location {
        uuid psychologist_id PK
        text location_id PK
    }
    psychologist_service {
        uuid psychologist_id PK
        text service_id PK
    }
    weekly_hours {
        uuid id PK
        uuid psychologist_id FK
        smallint weekday
        smallint start_minute
        smallint end_minute
        text mode
        text location_id FK
    }
    unavailability {
        uuid id PK
        uuid psychologist_id FK
        text kind
        timestamptz starts_at
        timestamptz ends_at
    }
    booking {
        uuid id PK
        text code UK
        uuid client_id FK
        uuid psychologist_id FK
        text service_id FK
        text mode
        text online_channel
        text location_id FK
        timestamptz start_at
        timestamptz end_at
        timestamptz blocked_until
        text status
        uuid created_by FK
    }
    app_user ||--o{ auth_session : has
    app_user ||--o{ email_token : receives
    app_user ||--o| profile_email_change : changes_email
    app_user o|--o| client : has_client_profile
    app_user o|--o| psychologist : has_psychologist_profile
    psychologist ||--o{ psychologist_location : works_at
    location ||--o{ psychologist_location : has_psychologists
    psychologist ||--o{ psychologist_service : offers
    service ||--o{ psychologist_service : offered_by
    psychologist ||--o{ weekly_hours : schedules
    location o|--o{ weekly_hours : optionally_at
    psychologist ||--o{ unavailability : blocks_time
    client ||--o{ booking : books
    psychologist ||--o{ booking : attends
    service ||--o{ booking : uses
    location o|--o{ booking : optionally_at
    app_user o|--o{ booking : creates
```

`booking_no_overlap` is a PostgreSQL exclusion constraint on psychologist and the interval from `start_at` to `blocked_until`; it prevents overlapping active bookings, including the configured break period.

## Urgent requests and client linking

```mermaid
erDiagram
    urgent_request {
        uuid id PK
        text booking_code UK
        text customer_name
        text email
        text whatsapp_number
        text session_type
        text location_id FK
        text status
        timestamptz submitted_at
        uuid client_id FK
        uuid appointment_id UK
        uuid assigned_psychologist_id FK
        text assigned_service_id FK
        text assigned_channel
        timestamptz proposed_start
        text arrival_status
        timestamptz estimated_departure_at
        text readiness
        uuid linked_by_admin_id FK
        uuid checked_in_by_admin_id FK
        uuid assigned_by_admin_id FK
        uuid confirmed_by_admin_id FK
    }
    urgent_request_status_history {
        bigint id PK
        uuid request_id FK
        uuid actor_id FK
        text old_status
        text new_status
        timestamptz changed_at
    }
    urgent_access {
        bytea token_hash PK
        uuid request_id FK
        timestamptz expires_at
        timestamptz used_at
        text purpose
    }
    client_account_link {
        bytea token_hash PK
        uuid client_id FK
        uuid actor_id FK
        text purpose
        text email
        timestamptz expires_at
        timestamptz used_at
    }
    urgent_request_limit {
        bytea key_hash PK
        timestamptz bucket PK
        int attempts
    }
    client {
        uuid id PK
    }
    booking {
        uuid id PK
    }
    psychologist {
        uuid id PK
    }
    service {
        text id PK
    }
    location {
        text id PK
    }
    app_user {
        uuid id PK
    }
    urgent_request ||--o{ urgent_request_status_history : tracks
    app_user ||--o{ urgent_request_status_history : acts_on
    urgent_request ||--o{ urgent_access : grants_access
    client ||--o{ urgent_request : may_be_linked
    booking o|--o| urgent_request : appointment_for
    psychologist o|--o{ urgent_request : may_be_assigned
    service o|--o{ urgent_request : may_be_assigned
    location o|--o{ urgent_request : used_for_onsite
    app_user o|--o{ urgent_request : links_client
    app_user o|--o{ urgent_request : checks_in
    app_user o|--o{ urgent_request : assigns
    app_user o|--o{ urgent_request : confirms
    client ||--o{ client_account_link : receives_link
    app_user ||--o{ client_account_link : issues_link
```

Urgent booking activity is also written to `audit_log` as JSON detail. The request stores the submitted contact snapshot separately from the optional linked `client` record. `urgent_request_limit` has no foreign key; it stores hashed rate-limit keys and time buckets.

## Waiting list and notifications

```mermaid
erDiagram
    session_waiting_list {
        uuid id PK
        uuid client_id FK
        uuid psychologist_id FK
        text service_id FK
        date preferred_date
        date preferred_date_end
        text_array periods
        text session_type
        text location_id FK
        text status
        text preferences_key
    }
    waiting_slot_state {
        uuid request_id PK
        text slot_key PK
        boolean available
        int generation
    }
    waiting_delivery {
        uuid id PK
        uuid request_id FK
        text slot_key
        int generation
        jsonb details
        timestamptz created_at
        timestamptz sent_at
    }
    account_notification {
        uuid id PK
        uuid user_id FK
        text kind
        jsonb details
        uuid delivery_id UK
        timestamptz created_at
        timestamptz read_at
        timestamptz dismissed_at
    }
    client {
        uuid id PK
    }
    psychologist {
        uuid id PK
    }
    service {
        text id PK
    }
    location {
        text id PK
    }
    app_user {
        uuid id PK
    }
    session_waiting_list ||--o{ waiting_slot_state : tracks_slots
    session_waiting_list ||--o{ waiting_delivery : sends_availability
    client ||--o{ session_waiting_list : requests
    psychologist o|--o{ session_waiting_list : optionally_prefers
    service ||--o{ session_waiting_list : matches
    location o|--o{ session_waiting_list : optionally_at
    app_user ||--o{ account_notification : receives
    waiting_delivery o|--o| account_notification : may_create
```

## Audit, messaging, and configuration

```mermaid
erDiagram
    message_log {
        uuid id PK
        uuid client_id FK
        uuid booking_id FK
        text kind
        timestamptz sent_at
    }
    audit_log {
        bigint id PK
        uuid actor_id FK
        text action
        uuid booking_id FK
        jsonb detail
        timestamptz at
    }
    setting {
        text key PK
        int value
    }
    client {
        uuid id PK
    }
    booking {
        uuid id PK
    }
    app_user {
        uuid id PK
    }
    client ||--o{ message_log : receives
    booking o|--o{ message_log : may_trigger
    app_user o|--o{ audit_log : performs
    booking o|--o{ audit_log : may_be_about
```
