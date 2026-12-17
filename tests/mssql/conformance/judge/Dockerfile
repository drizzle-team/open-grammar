FROM mcr.microsoft.com/dotnet/sdk:10.0@sha256:1c547a334138af68cb39bc40ac7cb312d805818994691ac7bd4548340947a0fa
WORKDIR /judge
COPY Judge.csproj packages.lock.json ./
RUN dotnet restore
COPY Program.cs ./
RUN dotnet publish --configuration Release --no-restore --output /out
ENTRYPOINT ["dotnet", "/out/Judge.dll"]
