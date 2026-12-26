from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from rest_framework import serializers
from . import registration


class RegistrationSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    display_name = serializers.CharField(max_length=80, trim_whitespace=True)
    password = serializers.CharField(write_only=True, min_length=12, max_length=128, trim_whitespace=False)
    locale = serializers.ChoiceField(choices=["en", "fr"], default="en")
    email_code = serializers.CharField(write_only=True, required=False, min_length=8, max_length=8,
                                       trim_whitespace=False)

    def validate_email(self, value):
        value = value.strip().lower()
        if not registration.requires_confirmation() and get_user_model().objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with these details cannot be created.")
        return value

    def validate(self, attrs):
        user = get_user_model()(email=attrs["email"], display_name=attrs["display_name"])
        try:
            validate_password(attrs["password"], user=user)
        except ValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages}) from exc
        return attrs


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, max_length=128, trim_whitespace=False)
    code = serializers.CharField(write_only=True, max_length=32, required=False, allow_blank=True)


class UserSerializer(serializers.ModelSerializer):
    can_manage_site = serializers.BooleanField(read_only=True)
    locale = serializers.ChoiceField(choices=["en", "fr"], read_only=True)
    must_change_password = serializers.BooleanField(read_only=True)
    mfa_enabled = serializers.BooleanField(read_only=True)
    mfa_required_by_policy = serializers.BooleanField(read_only=True)
    mfa_enrollment_required = serializers.BooleanField(read_only=True)

    class Meta:
        model = get_user_model()
        fields = ["id", "email", "display_name", "locale", "private_profile", "mfa_enabled",
                  "mfa_required_by_policy", "mfa_enrollment_required", "can_manage_site", "must_change_password"]


class PasswordProofSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, max_length=128, trim_whitespace=False)


class ChangePasswordSerializer(PasswordProofSerializer):
    new_password = serializers.CharField(write_only=True, min_length=12, max_length=128, trim_whitespace=False)
    code = serializers.CharField(write_only=True, required=False, max_length=32, allow_blank=True)


class CodeSerializer(serializers.Serializer):
    code = serializers.CharField(write_only=True, max_length=32)


class DisableSerializer(PasswordProofSerializer, CodeSerializer):
    pass


class ResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class ResetConfirmSerializer(PasswordProofSerializer):
    uid = serializers.UUIDField()
    token = serializers.CharField(write_only=True, max_length=128)


class SetupResponseSerializer(serializers.Serializer):
    secret = serializers.CharField()
    otpauth_uri = serializers.CharField()


class CodesResponseSerializer(serializers.Serializer):
    recovery_codes = serializers.ListField(child=serializers.CharField())

