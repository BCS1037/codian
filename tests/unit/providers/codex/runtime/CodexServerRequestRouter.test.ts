import type { ApprovalCallback, AskUserQuestionCallback } from '@/core/runtime/types';
import { setLocale } from '@/i18n/i18n';
import { CodexDynamicToolRegistry } from '@/providers/codex/runtime/CodexDynamicToolRegistry';
import { CodexServerRequestRouter } from '@/providers/codex/runtime/CodexServerRequestRouter';

describe('CodexServerRequestRouter', () => {
  let router: CodexServerRequestRouter;
  let mockApprovalCallback: jest.MockedFunction<ApprovalCallback>;
  let mockAskUserCallback: jest.MockedFunction<AskUserQuestionCallback>;

  beforeEach(() => {
    router = new CodexServerRequestRouter();
    mockApprovalCallback = jest.fn();
    mockAskUserCallback = jest.fn();
    router.setApprovalCallback(mockApprovalCallback);
    router.setAskUserCallback(mockAskUserCallback);
  });

  afterEach(() => {
    setLocale('en');
  });

  // -----------------------------------------------------------------------
  // Command execution approval
  // -----------------------------------------------------------------------

  describe('command execution approval', () => {
    const baseParams = {
      threadId: 't1',
      turnId: 'turn1',
      itemId: 'call_abc',
      command: 'echo test',
      cwd: '/workspace',
    };

    it('maps "allow" to "accept"', async () => {
      mockApprovalCallback.mockResolvedValue('allow');
      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        baseParams,
      );

      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'Bash',
        expect.objectContaining({ command: 'echo test' }),
        expect.any(String),
        expect.any(Object),
      );
      expect(result).toEqual({ decision: 'accept' });
    });

    it('maps "allow-always" to "acceptForSession"', async () => {
      mockApprovalCallback.mockResolvedValue('allow-always');
      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        baseParams,
      );
      expect(result).toEqual({ decision: 'acceptForSession' });
    });

    it('maps "deny" to "decline"', async () => {
      mockApprovalCallback.mockResolvedValue('deny');
      const onToolBlocked = jest.fn();
      router.setToolBlockedCallback(onToolBlocked);
      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        { ...baseParams, command: 'rm -rf /' },
      );
      expect(result).toEqual({ decision: 'decline' });
      expect(onToolBlocked).toHaveBeenCalledWith('call_abc');
    });

    it('maps "cancel" to "cancel"', async () => {
      mockApprovalCallback.mockResolvedValue('cancel');
      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        baseParams,
      );
      expect(result).toEqual({ decision: 'cancel' });
    });

    it('passes through network metadata and generic decision options to the approval callback', async () => {
      mockApprovalCallback.mockResolvedValue('allow');

      await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        {
          ...baseParams,
          reason: 'Needs network access',
          networkApprovalContext: { host: 'api.openai.com', protocol: 'https' },
          additionalPermissions: {
            network: { enabled: true },
            fileSystem: { read: ['/tmp'], write: ['/workspace'] },
            macos: null,
          },
          proposedExecpolicyAmendment: ['curl', 'https://api.openai.com/*'],
          proposedNetworkPolicyAmendments: [{ host: 'api.openai.com', action: 'allow' }],
          availableDecisions: [
            'accept',
            { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['curl', 'https://api.openai.com/*'] } },
            { applyNetworkPolicyAmendment: { network_policy_amendment: { host: 'api.openai.com', action: 'allow' } } },
            'decline',
          ],
        },
      );

      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'Bash',
        expect.objectContaining({
          command: 'echo test',
          cwd: '/workspace',
          additionalPermissions: {
            network: { enabled: true },
            fileSystem: { read: ['/tmp'], write: ['/workspace'] },
            macos: null,
          },
          proposedExecpolicyAmendment: ['curl', 'https://api.openai.com/*'],
          proposedNetworkPolicyAmendments: [{ host: 'api.openai.com', action: 'allow' }],
        }),
        expect.stringContaining('api.openai.com'),
        expect.objectContaining({
          networkApprovalContext: { host: 'api.openai.com', protocol: 'https' },
          decisionOptions: expect.arrayContaining([
            expect.objectContaining({ label: expect.any(String) }),
          ]),
        }),
      );
    });

    it('returns an execpolicy amendment decision when selected by option value', async () => {
      mockApprovalCallback.mockResolvedValue({
        type: 'select-option',
        value: JSON.stringify({
          acceptWithExecpolicyAmendment: {
            execpolicy_amendment: ['npm', 'test'],
          },
        }),
      } as any);

      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        baseParams,
      );

      expect(result).toEqual({
        decision: {
          acceptWithExecpolicyAmendment: {
            execpolicy_amendment: ['npm', 'test'],
          },
        },
      });
    });

    it('returns a network policy amendment decision when selected by option value', async () => {
      mockApprovalCallback.mockResolvedValue({
        type: 'select-option',
        value: JSON.stringify({
          applyNetworkPolicyAmendment: {
            network_policy_amendment: { host: 'api.openai.com', action: 'allow' },
          },
        }),
      } as any);

      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        baseParams,
      );

      expect(result).toEqual({
        decision: {
          applyNetworkPolicyAmendment: {
            network_policy_amendment: { host: 'api.openai.com', action: 'allow' },
          },
        },
      });
    });

  });

  // -----------------------------------------------------------------------
  // File change approval
  // -----------------------------------------------------------------------

  describe('file change approval', () => {
    const baseParams = {
      threadId: 't1',
      turnId: 'turn1',
      itemId: 'call_fc1',
    };

    it('maps "allow" to "accept"', async () => {
      mockApprovalCallback.mockResolvedValue('allow');
      const result = await router.handleServerRequest(
        'item/fileChange/requestApproval',
        { ...baseParams, reason: 'write to /foo' },
      );

      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'apply_patch',
        expect.any(Object),
        expect.any(String),
        expect.any(Object),
      );
      expect(result).toEqual({ decision: 'accept' });
    });

    it('maps "allow-always" to "acceptForSession"', async () => {
      mockApprovalCallback.mockResolvedValue('allow-always');
      const result = await router.handleServerRequest(
        'item/fileChange/requestApproval',
        baseParams,
      );
      expect(result).toEqual({ decision: 'acceptForSession' });
    });

    it('maps "deny" to "decline"', async () => {
      mockApprovalCallback.mockResolvedValue('deny');
      const result = await router.handleServerRequest(
        'item/fileChange/requestApproval',
        baseParams,
      );
      expect(result).toEqual({ decision: 'decline' });
    });

    it('maps "cancel" to "cancel"', async () => {
      mockApprovalCallback.mockResolvedValue('cancel');
      const result = await router.handleServerRequest(
        'item/fileChange/requestApproval',
        baseParams,
      );
      expect(result).toEqual({ decision: 'cancel' });
    });
  });

  // -----------------------------------------------------------------------
  // Permissions approval — structured response
  // -----------------------------------------------------------------------

  describe('permissions approval', () => {
    it('grants requested permissions with turn scope on allow', async () => {
      mockApprovalCallback.mockResolvedValue('allow');
      const result = await router.handleServerRequest(
        'item/permissions/requestApproval',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'perm1',
          permissions: {
            fileSystem: { read: ['/tmp'], write: ['/workspace'] },
            network: { enabled: true },
          },
        },
      );

      expect(result).toEqual({
        permissions: {
          fileSystem: { read: ['/tmp'], write: ['/workspace'] },
          network: { enabled: true },
        },
        scope: 'turn',
      });
    });

    it('grants requested permissions with session scope on allow-always', async () => {
      mockApprovalCallback.mockResolvedValue('allow-always');
      const result = await router.handleServerRequest(
        'item/permissions/requestApproval',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'perm1',
          permissions: {
            fileSystem: null,
            network: { enabled: true },
          },
        },
      );

      expect(result).toEqual({
        permissions: {
          fileSystem: null,
          network: { enabled: true },
        },
        scope: 'session',
      });
    });

    it('returns empty permissions on deny', async () => {
      mockApprovalCallback.mockResolvedValue('deny');
      const result = await router.handleServerRequest(
        'item/permissions/requestApproval',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'perm1',
          permissions: {
            fileSystem: { read: ['/tmp'] },
          },
        },
      );

      expect(result).toEqual({
        permissions: {},
        scope: 'turn',
      });
    });

    it('returns empty permissions on cancel', async () => {
      mockApprovalCallback.mockResolvedValue('cancel');
      const result = await router.handleServerRequest(
        'item/permissions/requestApproval',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'perm1',
          permissions: {
            network: { enabled: true },
          },
        },
      );

      expect(result).toEqual({
        permissions: {},
        scope: 'turn',
      });
    });
  });

  // -----------------------------------------------------------------------
  // Ask-user flow
  // -----------------------------------------------------------------------

  describe('ask-user flow', () => {
    it('routes user input request and returns formatted answers', async () => {
      mockAskUserCallback.mockResolvedValue({ q1: 'yes' });

      const result = await router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          questions: [{ id: 'q1', text: 'Proceed?' }],
        },
      );

      expect(mockAskUserCallback).toHaveBeenCalled();
      expect(result).toEqual({
        answers: { q1: { answers: ['yes'] } },
      });
    });

    it('passes through full question metadata to the ask-user callback', async () => {
      mockAskUserCallback.mockResolvedValue({ q1: 'token' });

      await router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'ask-1',
          questions: [
            {
              id: 'q1',
              header: 'API key',
              question: 'Enter token',
              options: null,
              isOther: true,
              isSecret: true,
            },
          ],
        },
      );

      expect(mockAskUserCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          questions: [
            {
              id: 'q1',
              header: 'API key',
              question: 'Enter token',
              options: null,
              isOther: true,
              isSecret: true,
            },
          ],
        }),
        expect.any(AbortSignal),
      );
    });

    it('preserves multi-answer arrays from the ask-user callback', async () => {
      mockAskUserCallback.mockResolvedValue({
        q1: ['option-a', 'option-b'],
      } as any);

      const result = await router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          questions: [{ id: 'q1', question: 'Proceed?', options: ['A', 'B'] }],
        },
      );

      expect(result).toEqual({
        answers: { q1: { answers: ['option-a', 'option-b'] } },
      });
    });

    it('returns empty answers when user cancels', async () => {
      mockAskUserCallback.mockResolvedValue(null);

      const result = await router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          questions: [{ id: 'q1', text: 'Proceed?' }],
        },
      );

      expect(result).toEqual({ answers: {} });
    });
  });

  // -----------------------------------------------------------------------
  // Fail-closed for missing callbacks
  // -----------------------------------------------------------------------

  describe('fail-closed for missing callbacks', () => {
    it('declines command approval when no callback is set', async () => {
      router.setApprovalCallback(null);
      const result = await router.handleServerRequest(
        'item/commandExecution/requestApproval',
        { threadId: 't1', turnId: 'turn1', itemId: 'call_1', command: 'echo hi', cwd: '/' },
      );
      expect(result).toEqual({ decision: 'decline' });
    });

    it('declines file change approval when no callback is set', async () => {
      router.setApprovalCallback(null);
      const result = await router.handleServerRequest(
        'item/fileChange/requestApproval',
        { threadId: 't1', turnId: 'turn1', itemId: 'fc_1' },
      );
      expect(result).toEqual({ decision: 'decline' });
    });

    it('returns empty permissions when no callback is set', async () => {
      router.setApprovalCallback(null);
      const result = await router.handleServerRequest(
        'item/permissions/requestApproval',
        {
          threadId: 't1',
          turnId: 'turn1',
          itemId: 'perm1',
          permissions: { network: { enabled: true } },
        },
      );
      expect(result).toEqual({ permissions: {}, scope: 'turn' });
    });

    it('returns empty answers when no ask-user callback is set', async () => {
      router.setAskUserCallback(null);
      const result = await router.handleServerRequest(
        'item/tool/requestUserInput',
        { threadId: 't1', turnId: 'turn1', questions: [{ id: 'q1', text: 'Q?' }] },
      );
      expect(result).toEqual({ answers: {} });
    });
  });

  // -----------------------------------------------------------------------
  // Ask-user abort signal
  // -----------------------------------------------------------------------

  describe('ask-user abort signal', () => {
    it('passes an AbortSignal to the ask-user callback', async () => {
      let capturedSignal: AbortSignal | undefined;
      mockAskUserCallback.mockImplementation(async (_input, signal) => {
        capturedSignal = signal;
        return { q1: 'yes' };
      });

      await router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          questions: [{ id: 'q1', text: 'Proceed?' }],
        },
      );

      expect(capturedSignal).toBeInstanceOf(AbortSignal);
      expect(capturedSignal!.aborted).toBe(false);
    });

    it('aborts the signal when abortPendingAskUser is called', async () => {
      let capturedSignal: AbortSignal | undefined;
      const deferred = {
        resolve: null as ((v: Record<string, string> | null) => void) | null,
      };

      mockAskUserCallback.mockImplementation((_input, signal) => {
        capturedSignal = signal;
        return new Promise<Record<string, string> | null>((resolve) => {
          deferred.resolve = resolve;
        });
      });

      const resultPromise = router.handleServerRequest(
        'item/tool/requestUserInput',
        {
          threadId: 't1',
          turnId: 'turn1',
          questions: [{ id: 'q1', text: 'Proceed?' }],
        },
      );

      // Wait for the callback to be invoked
      await new Promise(r => setTimeout(r, 10));
      expect(capturedSignal).toBeDefined();
      expect(capturedSignal!.aborted).toBe(false);

      router.abortPendingAskUser();
      expect(capturedSignal!.aborted).toBe(true);

      // Resolve the callback to let the promise finish
      deferred.resolve!(null);
      const result = await resultPromise;
      expect(result).toEqual({ answers: {} });
    });
  });

  // -----------------------------------------------------------------------
  // MCP elicitation confirmation
  // -----------------------------------------------------------------------

  describe('MCP elicitation confirmation', () => {
    const questionId = 'codex-mcp-elicitation-confirmation';
    const requestId = 'elicitation-1';
    const params = {
      threadId: 't1',
      turnId: 'turn1',
      serverName: 'calendar',
      mode: 'form',
      message: 'Create this event?',
      requestedSchema: { type: 'object', properties: {} },
    };

    beforeEach(() => {
      router.setActiveTurnValidator((threadId, turnId) => threadId === 't1' && turnId === 'turn1');
    });

    it('asks explicitly and accepts only the selected empty-form confirmation', async () => {
      mockAskUserCallback.mockResolvedValue({ [questionId]: 'accept' });

      const result = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params);

      expect(mockAskUserCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          questions: [expect.objectContaining({
            id: questionId,
            header: 'calendar',
            question: 'MCP server: calendar\n\nCreate this event?',
            options: expect.arrayContaining([
              expect.objectContaining({ value: 'cancel' }),
              expect.objectContaining({ value: 'decline' }),
              expect.objectContaining({ value: 'accept' }),
            ]),
          })],
        }),
        expect.any(AbortSignal),
      );
      expect(result).toEqual({ action: 'accept', content: {} });
    });

    it.each([
      ['decline', { action: 'decline', content: null }],
      ['cancel', { action: 'cancel', content: null }],
      ['unknown', { action: 'cancel', content: null }],
    ])('maps user choice %s safely', async (answer, expected) => {
      mockAskUserCallback.mockResolvedValue({ [questionId]: answer });

      await expect(router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params))
        .resolves.toEqual(expected);
    });

    it('cancels answers that are stale or not one exact scalar response', async () => {
      let active = true;
      router.setActiveTurnValidator(() => active);
      let resolveAnswer!: (answer: Record<string, string | string[]> | null) => void;
      mockAskUserCallback.mockImplementation(() => new Promise(resolve => { resolveAnswer = resolve; }));

      const staleResult = router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params);
      await Promise.resolve();
      active = false;
      resolveAnswer({ [questionId]: 'accept' });
      await expect(staleResult).resolves.toEqual({ action: 'cancel', content: null });

      router.setActiveTurnValidator(() => true);
      mockAskUserCallback.mockResolvedValueOnce({ [questionId]: ['accept'] });
      const arrayResult = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params);
      mockAskUserCallback.mockResolvedValueOnce({
        [questionId]: 'accept',
        unexpected: 'accept',
      });
      const extraAnswerResult = await router.handleServerRequest(
        requestId,
        'mcpServer/elicitation/request',
        params,
      );

      expect(arrayResult).toEqual({ action: 'cancel', content: null });
      expect(extraAnswerResult).toEqual({ action: 'cancel', content: null });
    });

    it('declines URL mode and schemas that are not exactly empty confirmation forms', async () => {
      const urlResult = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', {
        ...params,
        mode: 'url',
      });
      const schemaResult = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', {
        ...params,
        requestedSchema: { type: 'object', properties: { attendee: { type: 'string' } } },
      });

      expect(urlResult).toEqual({ action: 'decline', content: null });
      expect(schemaResult).toEqual({ action: 'decline', content: null });
      expect(mockAskUserCallback).not.toHaveBeenCalled();
    });

    it('cancels malformed or stale requests without showing a prompt', async () => {
      const missingTurn = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', {
        ...params,
        turnId: null,
      });
      router.setActiveTurnValidator(() => false);
      const staleTurn = await router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params);
      const missingRequestId = await router.handleServerRequest('mcpServer/elicitation/request', params);

      expect(missingTurn).toEqual({ action: 'cancel', content: null });
      expect(staleTurn).toEqual({ action: 'cancel', content: null });
      expect(missingRequestId).toEqual({ action: 'cancel', content: null });
      expect(mockAskUserCallback).not.toHaveBeenCalled();
    });

    it('cancels a request resolved while its prompt is still open', async () => {
      let resolveAnswer!: (answer: Record<string, string> | null) => void;
      let signal: AbortSignal | undefined;
      mockAskUserCallback.mockImplementation((_input, requestSignal) => {
        signal = requestSignal;
        return new Promise(resolve => { resolveAnswer = resolve; });
      });

      const resultPromise = router.handleServerRequest(requestId, 'mcpServer/elicitation/request', params);
      await Promise.resolve();
      expect(signal).toBeDefined();
      expect(router.abortPendingAskUser(requestId, 't1')).toBe(true);
      expect(signal!.aborted).toBe(true);
      resolveAnswer({ [questionId]: 'accept' });

      await expect(resultPromise).resolves.toEqual({ action: 'cancel', content: null });
    });
  });

  // -----------------------------------------------------------------------
  // Dynamic tools
  // -----------------------------------------------------------------------

  describe('dynamic tools', () => {
    it('routes registered dynamic tool calls and returns app-server content items', async () => {
      const registry = new CodexDynamicToolRegistry();
      const handler = jest.fn().mockResolvedValue({
        success: true,
        contentItems: [{ type: 'inputText', text: 'workspace paths' }],
      });
      registry.register({
        includeInThreadStart: true,
        namespace: {
          name: 'codex_app',
          description: 'Codex host tools',
        },
        tool: {
          type: 'function',
          name: 'load_workspace_dependencies',
          description: 'Load workspace dependencies',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        },
        handler,
      });
      router.setDynamicToolRegistry(registry);

      expect(registry.getThreadStartSpecs()).toEqual([{
        namespace: 'codex_app',
        name: 'load_workspace_dependencies',
        description: 'Load workspace dependencies',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      }]);

      const params = {
        threadId: 't1',
        turnId: 'turn1',
        callId: 'call1',
        namespace: 'codex_app',
        tool: 'load_workspace_dependencies',
        arguments: {},
      };
      const result = await router.handleServerRequest('item/tool/call', params);

      expect(handler).toHaveBeenCalledWith(params);
      expect(result).toEqual({
        success: true,
        contentItems: [{ type: 'inputText', text: 'workspace paths' }],
      });
    });

    it('rejects dynamic tool calls that were not registered', async () => {
      router.setDynamicToolRegistry(new CodexDynamicToolRegistry());

      await expect(router.handleServerRequest('item/tool/call', {
        threadId: 't1',
        turnId: 'turn1',
        callId: 'call1',
        namespace: 'codex_app',
        tool: 'unknown',
        arguments: {},
      })).rejects.toThrow('Unsupported dynamic tool');
    });
  });

  // -----------------------------------------------------------------------
  // Unsupported requests
  // -----------------------------------------------------------------------

  describe('unsupported requests', () => {
    it('throws for unknown request methods', async () => {
      await expect(
        router.handleServerRequest('unknown/method', {}),
      ).rejects.toThrow();
    });
  });

  // -----------------------------------------------------------------------
  // Localized approvals
  // -----------------------------------------------------------------------

  describe('localized approvals', () => {
    it('localizes command approval description and decision options in zh-CN', async () => {
      setLocale('zh-CN');
      mockApprovalCallback.mockResolvedValue('allow');

      await router.handleServerRequest('item/commandExecution/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_cmd',
        command: 'npm test',
        availableDecisions: [
          'accept',
          'acceptForSession',
          'decline',
          'cancel',
          { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['npm', 'test'] } },
          { applyNetworkPolicyAmendment: { network_policy_amendment: { host: 'api.openai.com', action: 'allow' } } },
        ],
      });

      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'Bash',
        expect.anything(),
        '执行：npm test',
        expect.objectContaining({
          decisionOptions: [
            expect.objectContaining({ label: '允许一次', value: 'allow-once', decision: 'allow' }),
            expect.objectContaining({ label: '始终允许', value: 'allow-always', decision: 'allow-always' }),
            expect.objectContaining({ label: '拒绝', value: 'deny', decision: 'deny' }),
            expect.objectContaining({ label: '取消', value: 'cancel', decision: 'cancel' }),
            expect.objectContaining({ label: '允许类似命令', description: '批准并保存执行策略变更。' }),
            expect.objectContaining({ label: '在此会话中允许 api.openai.com', description: '对 api.openai.com 应用允许规则。' }),
          ],
        }),
      );
    });

    it('localizes network command approval description in zh-CN', async () => {
      setLocale('zh-CN');
      mockApprovalCallback.mockResolvedValue('allow');

      await router.handleServerRequest('item/commandExecution/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_cmd',
        command: 'curl https://api.openai.com',
        networkApprovalContext: { protocol: 'https', host: 'api.openai.com' },
      });

      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'Bash',
        expect.anything(),
        '允许通过 https 访问 api.openai.com',
        expect.anything(),
      );
    });

    it('localizes file change approval descriptions in zh-CN', async () => {
      setLocale('zh-CN');
      mockApprovalCallback.mockResolvedValue('allow');

      await router.handleServerRequest('item/fileChange/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_fc',
        reason: 'update readme',
      });
      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'apply_patch',
        expect.anything(),
        '文件修改：update readme',
        expect.anything(),
      );

      mockApprovalCallback.mockClear();
      await router.handleServerRequest('item/fileChange/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_fc2',
      });
      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'apply_patch',
        expect.anything(),
        '文件修改',
        expect.anything(),
      );
    });

    it('localizes permissions approval descriptions in zh-CN', async () => {
      setLocale('zh-CN');
      mockApprovalCallback.mockResolvedValue('allow');

      await router.handleServerRequest('item/permissions/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_perm',
        reason: 'network call',
      });
      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'permissions',
        expect.anything(),
        '权限请求：network call',
        expect.anything(),
      );

      mockApprovalCallback.mockClear();
      await router.handleServerRequest('item/permissions/requestApproval', {
        threadId: 't1',
        turnId: 'turn1',
        itemId: 'call_perm2',
      });
      expect(mockApprovalCallback).toHaveBeenCalledWith(
        'permissions',
        expect.anything(),
        '权限请求',
        expect.anything(),
      );
    });
  });
});
