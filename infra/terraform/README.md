# Wdrożenie LoadPace w AWS

Infrastruktura jako kod (Terraform), region eu-central-1 (Frankfurt):

- **S3 + CloudFront**: pliki interfejsu i publiczny adres HTTPS z domyślnym certyfikatem CloudFront.
- **CloudFront `/api/*` → EC2**: żądania API trafiają do backendu bez buforowania. Port 8080 instancji jest otwarty tylko dla serwerów CloudFront.
- **EC2 (Amazon Linux 2023)**: Spring Boot i FastAPI w kontenerach Docker Compose (`compose.aws.yml`). Dostęp administracyjny przez Session Manager, bez SSH.
- **RDS PostgreSQL 16**: baza niedostępna z internetu, dostęp tylko z grupy bezpieczeństwa instancji, połączenie szyfrowane (`sslmode=require`).
- **SSM Parameter Store**: hasło bazy i sekret JWT. Instancja pobiera je przy starcie, więc nie ma ich w danych uruchomieniowych.

Import z Garmin Connect jest w tym wariancie wyłączony.

## Wdrożenie

1. Zaloguj się do AWS CLI (`aws configure` albo `aws sso login`) i sprawdź: `aws sts get-caller-identity`.
2. Przygotuj zmienne: `cp terraform.tfvars.example terraform.tfvars` i uzupełnij hasło oraz sekret JWT (`openssl rand -base64 32`).
3. Utwórz infrastrukturę:

   ```bash
   terraform init
   terraform plan
   terraform apply
   ```

4. Zbuduj interfejs z gałęzi `main` z pustym adresem API, żeby żądania szły pod ten sam adres co strona, i wgraj go do S3:

   ```bash
   cd ../../frontend
   VITE_API_URL= npm run build
   aws s3 sync dist "s3://$(terraform -chdir=../infra/terraform output -raw frontend_bucket)" --delete
   ```

5. Odczekaj około 10 minut. W tym czasie instancja buduje kontenery, a CloudFront rozgłasza konfigurację. Potem otwórz adres z `terraform output cloudfront_url`.

Instancja klonuje repozytorium z `repo_url` (domyślnie gałąź `main`), więc repozytorium musi być publiczne albo trzeba podać adres z tokenem tylko do odczytu.

## Koszty i usuwanie

EC2 t3.small, RDS db.t4g.micro i adres Elastic IP kosztują łącznie około 1 USD dziennie. S3 i CloudFront przy ruchu demonstracyjnym kosztują grosze. Na potrzeby zrzutów ekranu wystarczy wdrożyć infrastrukturę na kilka godzin i ją usunąć:

```bash
aws s3 rm "s3://$(terraform output -raw frontend_bucket)" --recursive
terraform destroy
```

Plik `terraform.tfstate` z kwietnia 2026 opisuje wcześniej utworzone S3 i CloudFront. Przed `apply` sprawdź w `terraform plan`, czy te zasoby nadal istnieją.
