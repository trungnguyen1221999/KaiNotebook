# Builds the API image. The build context is the backend/ folder:
#   docker build -t kainotebook-api backend
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# The project files come first, so the restore layer is reused until a package changes.
COPY src/KaiNoteBook.Domain/KaiNoteBook.Domain.csproj src/KaiNoteBook.Domain/
COPY src/KaiNoteBook.Application/KaiNoteBook.Application.csproj src/KaiNoteBook.Application/
COPY src/KaiNoteBook.Infrastructure/KaiNoteBook.Infrastructure.csproj src/KaiNoteBook.Infrastructure/
COPY src/KaiNoteBook.Api/KaiNoteBook.Api.csproj src/KaiNoteBook.Api/
RUN dotnet restore src/KaiNoteBook.Api/KaiNoteBook.Api.csproj

COPY src/ src/
RUN dotnet publish src/KaiNoteBook.Api/KaiNoteBook.Api.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

# Cài native library Kerberos/GSSAPI khi còn là root, rồi mới chuyển sang user app
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgssapi-krb5-2 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app .

# The base image ships an unprivileged "app" user.
USER app
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "KaiNoteBook.Api.dll"]