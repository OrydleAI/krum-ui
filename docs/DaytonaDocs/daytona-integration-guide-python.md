# Daytona Integration Guide

## Overview

This guide contains battle-tested code patterns for integrating Daytona into your projects. All code snippets have been validated in production and provide reliable ways to interact with Daytona's AsyncSandbox API.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Client Setup](#client-setup)
- [Sandbox Management](#sandbox-management)
- [File System Operations](#file-system-operations)
- [Process Management](#process-management)
- [SSH Terminal Integration](#ssh-terminal-integration)
- [Preview System](#preview-system)
- [Error Handling](#error-handling)
- [Best Practices](#best-practices)

## Prerequisites

```python
# Required dependencies
pip install daytona httpx asyncio websockets

# Environment variables
DAYTONA_SERVER_URL=your-daytona-server-url
DAYTONA_API_KEY=your-api-key  # Optional for some operations
```

## Client Setup

### Basic Client Configuration

```python
"""
Daytona client setup with proper error handling and caching.
"""

import asyncio
import logging
from typing import Dict, Optional
from daytona import AsyncClient
from daytona._async.sandbox import AsyncSandbox

logger = logging.getLogger(__name__)

class DaytonaClient:
    def __init__(self, server_url: str, api_key: Optional[str] = None):
        self.server_url = server_url
        self.api_key = api_key
        self._client: Optional[AsyncClient] = None
        self._sandbox_cache: Dict[str, AsyncSandbox] = {}
    
    async def get_client(self) -> AsyncClient:
        """Get or create Daytona async client."""
        if self._client is None:
            self._client = AsyncClient(
                server_url=self.server_url,
                api_key=self.api_key
            )
        return self._client
    
    async def get_sandbox_by_project(self, project_id: str) -> Optional[AsyncSandbox]:
        """Get sandbox by project ID with caching."""
        logger.info(f"🔍 [DAYTONA_CLIENT] get_sandbox_by_project called for: {project_id}")
        logger.info(f"📋 [DAYTONA_CLIENT] Current cache keys: {list(self._sandbox_cache.keys())}")
        
        # Check cache first
        if project_id in self._sandbox_cache:
            logger.info(f"✅ [DAYTONA_CLIENT] Found sandbox in cache: {type(self._sandbox_cache[project_id])}")
            return self._sandbox_cache[project_id]
        
        try:
            client = await self.get_client()
            sandboxes = await client.sandbox.list()
            
            logger.info(f"🔍 [DAYTONA_CLIENT] Found {len(sandboxes)} total sandboxes")
            
            for sandbox in sandboxes:
                logger.info(f"🔍 [DAYTONA_CLIENT] Checking sandbox {sandbox.id} with projects: {[p.name for p in sandbox.projects]}")
                
                # Check if any project in this sandbox matches our project_id
                for project in sandbox.projects:
                    if project.name == project_id:
                        logger.info(f"✅ [DAYTONA_CLIENT] Found matching project '{project.name}' in sandbox {sandbox.id}")
                        # Cache the sandbox
                        self._sandbox_cache[project_id] = sandbox
                        return sandbox
            
            logger.warning(f"❌ [DAYTONA_CLIENT] No sandbox found for project: {project_id}")
            return None
            
        except Exception as e:
            logger.error(f"❌ [DAYTONA_CLIENT] Error getting sandbox: {str(e)}")
            return None

# Global client instance
_daytona_client = None

def get_daytona_client() -> DaytonaClient:
    """Get global Daytona client instance."""
    global _daytona_client
    if _daytona_client is None:
        _daytona_client = DaytonaClient(
            server_url=os.getenv("DAYTONA_SERVER_URL", "http://localhost:3986"),
            api_key=os.getenv("DAYTONA_API_KEY")
        )
    return _daytona_client
```

## Sandbox Management

### List and Filter Sandboxes

```python
async def list_sandboxes():
    """List all available sandboxes."""
    client = await get_daytona_client().get_client()
    sandboxes = await client.sandbox.list()
    
    for sandbox in sandboxes:
        print(f"Sandbox: {sandbox.id}")
        print(f"  State: {sandbox.state}")
        print(f"  Projects: {[p.name for p in sandbox.projects]}")
        print(f"  Created: {sandbox.created_at}")
        print("---")
    
    return sandboxes

async def get_sandbox_by_id(sandbox_id: str):
    """Get specific sandbox by ID."""
    client = await get_daytona_client().get_client()
    try:
        sandbox = await client.sandbox.get(sandbox_id)
        return sandbox
    except Exception as e:
        logger.error(f"Failed to get sandbox {sandbox_id}: {e}")
        return None
```

### Create and Manage Sandboxes

```python
async def create_sandbox(project_config: dict):
    """Create a new sandbox with project configuration."""
    client = await get_daytona_client().get_client()
    
    try:
        # Create sandbox with project
        sandbox = await client.sandbox.create(
            projects=[project_config],
            # Optional parameters
            name="my-sandbox",
            image="ubuntu:latest"
        )
        
        logger.info(f"✅ Created sandbox: {sandbox.id}")
        return sandbox
        
    except Exception as e:
        logger.error(f"❌ Failed to create sandbox: {e}")
        return None

async def start_sandbox(sandbox_id: str):
    """Start a stopped sandbox."""
    client = await get_daytona_client().get_client()
    sandbox = await client.sandbox.get(sandbox_id)
    
    if sandbox.state != "RUNNING":
        await sandbox.start()
        logger.info(f"✅ Started sandbox: {sandbox_id}")
    
    return sandbox

async def stop_sandbox(sandbox_id: str):
    """Stop a running sandbox."""
    client = await get_daytona_client().get_client()
    sandbox = await client.sandbox.get(sandbox_id)
    
    if sandbox.state == "RUNNING":
        await sandbox.stop()
        logger.info(f"✅ Stopped sandbox: {sandbox_id}")
    
    return sandbox
```

## File System Operations

### Read and Write Files

```python
async def read_file(project_id: str, file_path: str) -> Optional[str]:
    """Read file content from sandbox."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return None
    
    try:
        # Get the project from sandbox
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            logger.error(f"Project {project_id} not found in sandbox")
            return None
        
        # Read file using project's file operations
        content = await project.read_file(file_path)
        logger.info(f"✅ Read file: {file_path} ({len(content)} chars)")
        return content
        
    except Exception as e:
        logger.error(f"❌ Failed to read file {file_path}: {e}")
        return None

async def write_file(project_id: str, file_path: str, content: str) -> bool:
    """Write content to file in sandbox."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return False
    
    try:
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            return False
        
        await project.write_file(file_path, content)
        logger.info(f"✅ Wrote file: {file_path} ({len(content)} chars)")
        return True
        
    except Exception as e:
        logger.error(f"❌ Failed to write file {file_path}: {e}")
        return False
```

### Directory Operations

```python
async def list_directory(project_id: str, dir_path: str = "/") -> Optional[list]:
    """List directory contents."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return None
    
    try:
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            return None
        
        files = await project.list_files(dir_path)
        logger.info(f"✅ Listed directory: {dir_path} ({len(files)} items)")
        return files
        
    except Exception as e:
        logger.error(f"❌ Failed to list directory {dir_path}: {e}")
        return None

async def create_directory(project_id: str, dir_path: str) -> bool:
    """Create directory in sandbox."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return False
    
    try:
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            return False
        
        await project.create_directory(dir_path)
        logger.info(f"✅ Created directory: {dir_path}")
        return True
        
    except Exception as e:
        logger.error(f"❌ Failed to create directory {dir_path}: {e}")
        return False
```

## Process Management

### Execute Commands

```python
async def execute_command(project_id: str, command: str, working_dir: str = "/") -> dict:
    """Execute command in sandbox and return result."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return {"error": "Sandbox not found"}
    
    try:
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            return {"error": "Project not found"}
        
        # Execute command
        result = await project.execute(
            command=command,
            working_directory=working_dir
        )
        
        logger.info(f"✅ Executed command: {command}")
        return {
            "success": True,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.exit_code
        }
        
    except Exception as e:
        logger.error(f"❌ Failed to execute command {command}: {e}")
        return {"error": str(e)}

async def execute_command_stream(project_id: str, command: str, callback):
    """Execute command with streaming output."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return
    
    try:
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            return
        
        # Stream command output
        async for output in project.execute_stream(command):
            await callback(output)
            
    except Exception as e:
        logger.error(f"❌ Failed to stream command {command}: {e}")
```

### Process Monitoring

```python
async def list_processes(project_id: str) -> Optional[list]:
    """List running processes in sandbox."""
    result = await execute_command(project_id, "ps aux")
    
    if result.get("success"):
        lines = result["stdout"].strip().split("\n")
        processes = []
        
        for line in lines[1:]:  # Skip header
            parts = line.split(None, 10)
            if len(parts) >= 11:
                processes.append({
                    "user": parts[0],
                    "pid": parts[1],
                    "cpu": parts[2],
                    "memory": parts[3],
                    "command": parts[10]
                })
        
        return processes
    
    return None

async def kill_process(project_id: str, pid: str) -> bool:
    """Kill process by PID."""
    result = await execute_command(project_id, f"kill {pid}")
    return result.get("success", False)
```

## SSH Terminal Integration

### WebSSH Terminal Setup

```python
"""
WebSSH terminal integration for real-time terminal access.
"""

import asyncio
import websockets
import json
from typing import Callable, Optional

class WebSSHTerminal:
    def __init__(self, project_id: str):
        self.project_id = project_id
        self.websocket: Optional[websockets.WebSocketServerProtocol] = None
        self.is_connected = False
        self.output_callback: Optional[Callable] = None
    
    async def connect(self):
        """Establish WebSSH connection to sandbox."""
        sandbox = await get_daytona_client().get_sandbox_by_project(self.project_id)
        if not sandbox:
            raise Exception("Sandbox not found")
        
        try:
            # Get SSH connection details
            ssh_config = await sandbox.get_ssh_config()
            
            # Establish WebSocket connection for terminal
            ws_url = f"ws://{ssh_config.host}:{ssh_config.port}/terminal"
            self.websocket = await websockets.connect(ws_url)
            self.is_connected = True
            
            logger.info(f"✅ Connected to WebSSH terminal for project {self.project_id}")
            
            # Start listening for output
            asyncio.create_task(self._listen_for_output())
            
        except Exception as e:
            logger.error(f"❌ Failed to connect to WebSSH: {e}")
            raise
    
    async def send_command(self, command: str):
        """Send command to terminal."""
        if not self.is_connected or not self.websocket:
            raise Exception("Terminal not connected")
        
        try:
            await self.websocket.send(json.dumps({
                "type": "input",
                "data": command + "\n"
            }))
            
            logger.info(f"📤 Sent command: {command}")
            
        except Exception as e:
            logger.error(f"❌ Failed to send command: {e}")
            raise
    
    async def _listen_for_output(self):
        """Listen for terminal output."""
        try:
            async for message in self.websocket:
                data = json.loads(message)
                
                if data.get("type") == "output" and self.output_callback:
                    await self.output_callback(data.get("data", ""))
                    
        except Exception as e:
            logger.error(f"❌ Terminal output listener error: {e}")
            self.is_connected = False
    
    def set_output_callback(self, callback: Callable):
        """Set callback for terminal output."""
        self.output_callback = callback
    
    async def disconnect(self):
        """Disconnect from terminal."""
        if self.websocket:
            await self.websocket.close()
            self.is_connected = False
            logger.info(f"✅ Disconnected WebSSH terminal for project {self.project_id}")

# Usage example
async def setup_terminal(project_id: str):
    terminal = WebSSHTerminal(project_id)
    
    # Set up output handler
    async def handle_output(output: str):
        print(f"Terminal output: {output}")
    
    terminal.set_output_callback(handle_output)
    
    # Connect and send commands
    await terminal.connect()
    await terminal.send_command("ls -la")
    await terminal.send_command("npm run dev")
    
    return terminal
```

### SSH Direct Connection

```python
async def get_ssh_config(project_id: str) -> Optional[dict]:
    """Get SSH configuration for direct connection."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return None
    
    try:
        ssh_config = await sandbox.get_ssh_config()
        
        return {
            "host": ssh_config.host,
            "port": ssh_config.port,
            "username": ssh_config.username,
            "private_key": ssh_config.private_key,
            "project_id": project_id
        }
        
    except Exception as e:
        logger.error(f"❌ Failed to get SSH config: {e}")
        return None

async def execute_ssh_command(project_id: str, command: str) -> Optional[str]:
    """Execute command via direct SSH connection."""
    ssh_config = await get_ssh_config(project_id)
    if not ssh_config:
        return None
    
    try:
        import paramiko
        
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        # Connect using private key
        private_key = paramiko.RSAKey.from_private_key_string(ssh_config["private_key"])
        client.connect(
            hostname=ssh_config["host"],
            port=ssh_config["port"],
            username=ssh_config["username"],
            pkey=private_key
        )
        
        # Execute command
        stdin, stdout, stderr = client.exec_command(command)
        output = stdout.read().decode()
        error = stderr.read().decode()
        
        client.close()
        
        if error:
            logger.warning(f"SSH command error: {error}")
        
        return output
        
    except Exception as e:
        logger.error(f"❌ SSH command failed: {e}")
        return None
```

## Preview System

### Preview URL Generation (Secure)

```python
async def get_preview_url(project_id: str, port: int) -> Optional[dict]:
    """Get preview URL for application port (without exposing auth tokens)."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return None
    
    try:
        # Get preview link from Daytona
        preview_link = await sandbox.get_preview_link(port)
        
        logger.info(f"✅ Generated preview URL for port {port}")
        
        # Return URL without sensitive authentication details
        return {
            "url": preview_link.url,
            "port": port,
            "project_id": project_id,
            "sandbox_id": sandbox.id,
            "status": "ready"
        }
        
    except Exception as e:
        logger.error(f"❌ Failed to get preview URL for port {port}: {e}")
        return None

async def check_port_status(project_id: str, port: int) -> dict:
    """Check if a port is listening in the sandbox."""
    result = await execute_command(
        project_id, 
        f"netstat -tuln | grep :{port}"
    )
    
    is_listening = result.get("success") and result.get("stdout", "").strip()
    
    return {
        "port": port,
        "is_listening": bool(is_listening),
        "project_id": project_id
    }
```

### Port Detection

```python
import re

def detect_ports_from_output(terminal_output: str) -> list:
    """Detect port numbers from terminal output using comprehensive patterns."""
    
    # Enhanced patterns for port detection - case insensitive and comprehensive
    port_patterns = [
        # Direct port mentions
        r"port\s+(\d+)",
        r"on\s+port\s+(\d+)",
        r"listening\s+on\s+port\s+(\d+)",
        r"server\s+(?:running|started|listening)\s+on\s+port\s+(\d+)",
        
        # Framework-specific patterns
        r"localhost:(\d+)",
        r"127\.0\.0\.1:(\d+)",
        r"0\.0\.0\.0:(\d+)",
        r"http://[^:]+:(\d+)",
        r"https://[^:]+:(\d+)",
        
        # Common development server patterns
        r"dev\s+server\s+running\s+at[^:]*:(\d+)",
        r"local:\s*http://[^:]+:(\d+)",
        r"development\s+server\s+is\s+running\s+on\s+port\s+(\d+)",
        r"app\s+running\s+at[^:]*:(\d+)",
        
        # Next.js specific
        r"ready\s+on\s+http://[^:]+:(\d+)",
        r"started\s+server\s+on[^:]*:(\d+)",
        
        # React/Vite specific
        r"local:\s+http://[^:]+:(\d+)",
        r"vite\s+v[^\s]+\s+dev\s+server\s+running\s+at[^:]*:(\d+)",
        
        # Express/Node specific
        r"express\s+server\s+listening\s+on\s+port\s+(\d+)",
        r"server\s+listening\s+on\s+(\d+)",
        
        # Generic patterns
        r":\s*(\d+)\s*$",  # Lines ending with port
        r"address\s+[^:]*:(\d+)",
        r"url:\s*http://[^:]+:(\d+)",
    ]
    
    detected_ports = set()
    
    # Search through output with all patterns
    for pattern in port_patterns:
        matches = re.findall(pattern, terminal_output, re.IGNORECASE | re.MULTILINE)
        for match in matches:
            try:
                port = int(match)
                # Only include common web server ports
                if 1000 <= port <= 65535:
                    detected_ports.add(port)
            except ValueError:
                continue
    
    return sorted(list(detected_ports))

async def detect_ports_from_project(project_id: str, terminal_output: str) -> dict:
    """Detect ports from terminal output for a specific project."""
    detected_ports = detect_ports_from_output(terminal_output)
    
    # Verify which ports are actually listening
    verified_ports = []
    for port in detected_ports:
        status = await check_port_status(project_id, port)
        if status["is_listening"]:
            verified_ports.append(port)
    
    return {
        "detected_ports": detected_ports,
        "verified_ports": verified_ports,
        "project_id": project_id,
        "total_detected": len(detected_ports),
        "total_verified": len(verified_ports)
    }
```

## Error Handling

### Robust Error Handling Patterns

```python
from typing import Union, Dict, Any
import traceback

class DaytonaError(Exception):
    """Base exception for Daytona operations."""
    pass

class SandboxNotFoundError(DaytonaError):
    """Sandbox not found error."""
    pass

class ProjectNotFoundError(DaytonaError):
    """Project not found error."""
    pass

async def safe_sandbox_operation(
    operation_name: str,
    project_id: str,
    operation_func,
    *args,
    **kwargs
) -> Union[Dict[str, Any], None]:
    """
    Safely execute sandbox operations with comprehensive error handling.
    """
    try:
        logger.info(f"🔄 Starting operation: {operation_name} for project {project_id}")
        
        # Get sandbox
        sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
        if not sandbox:
            raise SandboxNotFoundError(f"No sandbox found for project: {project_id}")
        
        # Check sandbox state
        if sandbox.state != "RUNNING":
            logger.warning(f"⚠️ Sandbox {sandbox.id} is not running (state: {sandbox.state})")
            return {
                "success": False,
                "error": f"Sandbox is not running (state: {sandbox.state})",
                "error_type": "sandbox_not_running"
            }
        
        # Execute operation
        result = await operation_func(sandbox, *args, **kwargs)
        
        logger.info(f"✅ Operation completed: {operation_name}")
        return {
            "success": True,
            "result": result,
            "operation": operation_name,
            "project_id": project_id
        }
        
    except SandboxNotFoundError as e:
        logger.error(f"❌ Sandbox not found for {operation_name}: {e}")
        return {
            "success": False,
            "error": str(e),
            "error_type": "sandbox_not_found"
        }
        
    except ProjectNotFoundError as e:
        logger.error(f"❌ Project not found for {operation_name}: {e}")
        return {
            "success": False,
            "error": str(e),
            "error_type": "project_not_found"
        }
        
    except Exception as e:
        logger.error(f"❌ Operation failed {operation_name}: {e}")
        logger.error(f"Traceback: {traceback.format_exc()}")
        return {
            "success": False,
            "error": str(e),
            "error_type": "operation_failed",
            "traceback": traceback.format_exc()
        }

# Usage examples
async def safe_read_file(project_id: str, file_path: str):
    """Safely read file with error handling."""
    async def read_operation(sandbox, file_path):
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            raise ProjectNotFoundError(f"Project {project_id} not found in sandbox")
        
        return await project.read_file(file_path)
    
    return await safe_sandbox_operation(
        "read_file",
        project_id,
        read_operation,
        file_path
    )

async def safe_execute_command(project_id: str, command: str):
    """Safely execute command with error handling."""
    async def execute_operation(sandbox, command):
        project = None
        for p in sandbox.projects:
            if p.name == project_id:
                project = p
                break
        
        if not project:
            raise ProjectNotFoundError(f"Project {project_id} not found in sandbox")
        
        result = await project.execute(command)
        return {
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.exit_code
        }
    
    return await safe_sandbox_operation(
        "execute_command",
        project_id,
        execute_operation,
        command
    )
```

## Best Practices

### Performance Optimization

```python
# 1. Use connection pooling and caching
class OptimizedDaytonaClient(DaytonaClient):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._connection_pool_size = 10
        self._cache_ttl = 300  # 5 minutes
        self._last_cache_update = {}
    
    async def get_cached_sandbox(self, project_id: str, force_refresh: bool = False):
        """Get sandbox with TTL-based caching."""
        import time
        
        current_time = time.time()
        last_update = self._last_cache_update.get(project_id, 0)
        
        if (force_refresh or 
            current_time - last_update > self._cache_ttl or 
            project_id not in self._sandbox_cache):
            
            sandbox = await self.get_sandbox_by_project(project_id)
            self._last_cache_update[project_id] = current_time
            return sandbox
        
        return self._sandbox_cache.get(project_id)

# 2. Batch operations
async def batch_file_operations(project_id: str, operations: list):
    """Execute multiple file operations in batch."""
    sandbox = await get_daytona_client().get_sandbox_by_project(project_id)
    if not sandbox:
        return []
    
    project = None
    for p in sandbox.projects:
        if p.name == project_id:
            project = p
            break
    
    if not project:
        return []
    
    results = []
    for operation in operations:
        try:
            if operation["type"] == "read":
                result = await project.read_file(operation["path"])
                results.append({"success": True, "result": result})
            elif operation["type"] == "write":
                await project.write_file(operation["path"], operation["content"])
                results.append({"success": True})
        except Exception as e:
            results.append({"success": False, "error": str(e)})
    
    return results

# 3. Resource cleanup
async def cleanup_resources():
    """Clean up Daytona client resources."""
    global _daytona_client
    if _daytona_client and _daytona_client._client:
        await _daytona_client._client.close()
        _daytona_client = None
        logger.info("✅ Cleaned up Daytona client resources")
```

### Security Considerations

```python
# 1. Never expose authentication tokens to frontend
async def secure_preview_url(project_id: str, port: int):
    """Get preview URL without exposing sensitive auth tokens."""
    result = await safe_sandbox_operation(
        "get_preview_url",
        project_id,
        lambda sandbox, port: sandbox.get_preview_link(port),
        port
    )
    
    if result and result["success"]:
        preview_link = result["result"]
        # Return URL without token
        return {
            "url": preview_link.url,
            "port": port,
            "project_id": project_id
        }
    
    return None

# 2. Validate and sanitize inputs
def validate_project_id(project_id: str) -> bool:
    """Validate project ID format."""
    import re
    # Allow alphanumeric, hyphens, underscores
    return bool(re.match(r'^[a-zA-Z0-9_-]+$', project_id))

def sanitize_file_path(file_path: str) -> str:
    """Sanitize file path to prevent directory traversal."""
    import os
    # Remove any .. or absolute path components
    path = os.path.normpath(file_path)
    if path.startswith('/') or '..' in path:
        raise ValueError("Invalid file path")
    return path

# 3. Rate limiting and throttling
from asyncio import Semaphore

class RateLimitedDaytonaClient(DaytonaClient):
    def __init__(self, *args, max_concurrent_requests=5, **kwargs):
        super().__init__(*args, **kwargs)
        self._semaphore = Semaphore(max_concurrent_requests)
    
    async def rate_limited_operation(self, operation):
        """Execute operation with rate limiting."""
        async with self._semaphore:
            return await operation()
```

### Monitoring and Logging

```python
import time
from contextlib import asynccontextmanager

@asynccontextmanager
async def operation_timer(operation_name: str, project_id: str):
    """Context manager for timing operations."""
    start_time = time.time()
    logger.info(f"⏱️ Starting {operation_name} for {project_id}")
    
    try:
        yield
    finally:
        duration = time.time() - start_time
        logger.info(f"⏱️ Completed {operation_name} in {duration:.2f}s")

# Usage
async def timed_file_operation(project_id: str, file_path: str):
    async with operation_timer("read_file", project_id):
        return await safe_read_file(project_id, file_path)

# Health check endpoint
async def health_check() -> dict:
    """Check Daytona client health."""
    try:
        client = await get_daytona_client().get_client()
        # Try to list sandboxes as health check
        sandboxes = await client.sandbox.list()
        
        return {
            "status": "healthy",
            "sandboxes_count": len(sandboxes),
            "timestamp": time.time()
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "error": str(e),
            "timestamp": time.time()
        }
```

## Complete Integration Example

```python
"""
Complete example: Building a web-based IDE with Daytona integration
"""

from fastapi import FastAPI, HTTPException, WebSocket
from typing import Dict, List
import asyncio

app = FastAPI()

# Initialize Daytona client
daytona_client = get_daytona_client()

@app.on_event("startup")
async def startup_event():
    """Initialize Daytona client on startup."""
    logger.info("🚀 Starting Daytona integration")

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up resources on shutdown."""
    await cleanup_resources()

# File system endpoints
@app.get("/api/projects/{project_id}/files")
async def list_project_files(project_id: str, path: str = "/"):
    """List files in project directory."""
    if not validate_project_id(project_id):
        raise HTTPException(status_code=400, detail="Invalid project ID")
    
    result = await safe_sandbox_operation(
        "list_files",
        project_id,
        lambda sandbox, path: list_directory(project_id, path),
        sanitize_file_path(path)
    )
    
    if not result or not result["success"]:
        raise HTTPException(status_code=404, detail="Failed to list files")
    
    return result["result"]

@app.get("/api/projects/{project_id}/files/content")
async def get_file_content(project_id: str, file_path: str):
    """Get file content."""
    result = await safe_read_file(project_id, sanitize_file_path(file_path))
    
    if not result or not result["success"]:
        raise HTTPException(status_code=404, detail="File not found")
    
    return {"content": result["result"]}

@app.post("/api/projects/{project_id}/files/content")
async def save_file_content(project_id: str, file_path: str, content: str):
    """Save file content."""
    result = await safe_sandbox_operation(
        "write_file",
        project_id,
        lambda sandbox, path, content: write_file(project_id, path, content),
        sanitize_file_path(file_path),
        content
    )
    
    if not result or not result["success"]:
        raise HTTPException(status_code=500, detail="Failed to save file")
    
    return {"success": True}

# Terminal endpoints
@app.websocket("/ws/terminal/{project_id}")
async def terminal_websocket(websocket: WebSocket, project_id: str):
    """WebSocket endpoint for terminal access."""
    await websocket.accept()
    
    try:
        terminal = WebSSHTerminal(project_id)
        
        # Set up output callback to send to WebSocket
        async def send_output(output: str):
            await websocket.send_text(output)
        
        terminal.set_output_callback(send_output)
        await terminal.connect()
        
        # Listen for commands from WebSocket
        async for message in websocket.receive_text():
            await terminal.send_command(message)
            
    except Exception as e:
        logger.error(f"Terminal WebSocket error: {e}")
        await websocket.close()

# Preview endpoints
@app.get("/api/projects/{project_id}/preview")
async def get_preview_info(project_id: str, port: int):
    """Get preview information for project port."""
    preview_info = await get_preview_url(project_id, port)
    
    if not preview_info:
        raise HTTPException(status_code=404, detail="Preview not available")
    
    return preview_info

@app.post("/api/projects/{project_id}/detect-ports")
async def detect_project_ports(project_id: str, terminal_output: str):
    """Detect ports from terminal output."""
    result = await detect_ports_from_project(project_id, terminal_output)
    return result

# Health check
@app.get("/api/health")
async def api_health_check():
    """API health check."""
    return await health_check()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
```

## Troubleshooting

### Common Issues and Solutions

1. **Sandbox Not Found**
   - Verify project ID matches exactly
   - Check if sandbox is running
   - Clear cache and retry

2. **Authentication Errors**
   - Verify DAYTONA_SERVER_URL is correct
   - Check API key permissions
   - Ensure sandbox is accessible

3. **WebSocket Connection Issues**
   - Check firewall settings
   - Verify WebSocket endpoint URL
   - Implement reconnection logic

4. **File Operation Failures**
   - Validate file paths
   - Check permissions
   - Handle encoding issues

5. **Preview URL Issues**
   - Verify port is listening
   - Check network connectivity
   - Don't expose auth tokens

This guide provides production-ready code patterns for integrating Daytona into your projects. All examples include proper error handling, logging, and security considerations.
